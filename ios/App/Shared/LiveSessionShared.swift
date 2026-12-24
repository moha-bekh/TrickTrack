// Shared by the App target and the TrickTrackWidget extension (both compile this file).
//
// ── Tap queue (App Group "group.com.moha.tricktrack", UserDefaults key "pendingTaps") ──────────────
// A JSON array (UTF-8 string) of taps waiting to become Attempts in the app's database:
//
//   [{ "id": "UUID", "sessionId": "…", "landed": true, "timestamp": 1734520000123,
//      "trickId": "…"?, "stance": "regular|fakie|nollie|switch"?, "source": "lock|watch"? }]
//
// - id: unique per tap (UUID). The app turns a tap into the Attempt "tap-<id>", so replaying a tap
//   never creates a second attempt (bulkPut overwrites).
// - timestamp: milliseconds since 1970, when the rider tapped (the attempt keeps this time).
// - trickId/stance: the pair shown when the rider tapped (copied from the activity's base state).
//   Absent: the app uses the session's current pair.
// - undoes: present on an UNDO entry (Apple Watch "undo last tap" when the tap was already taken by the app):
//   the app deletes the attempt "tap-<undoes>" instead of recording one. landed/trickId/stance are those of
//   the cancelled tap (so the optimistic tallies can subtract it). See WatchProtocol.swift.
// Writers append under TapQueue.lock (Live Activity intent, Watch relay: all run in the app process).
// The app reads with peek() then ack(ids) (crash-safe), or drain() (read and clear atomically).
//
// ── Base state (key "liveBase") ───────────────────────────────────────────────────────────────────
// The last ContentState pushed by the app (JS) for the running session, as JSON {sessionId, state}.
// Displayed state = base + taps still in the queue (optimistic tallies), so concurrent taps never
// overwrite each other and a drained queue converges to what the app computed.

import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(AppIntents)
import AppIntents
#endif

let trickTrackAppGroup = "group.com.moha.tricktrack"

extension Notification.Name {
    /// Posted (in-process) when a tap was queued; the LiveSession plugin forwards it to JS.
    static let trickTrackTapsAvailable = Notification.Name("TrickTrackTapsAvailable")
}

// MARK: - Activity attributes

@available(iOS 16.1, *)
struct TrickTrackSessionAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// "Kickflip R": trick name and stance initial, already formatted by the app.
        var trick: String
        var trickId: String?
        var stance: String?
        var sessionAttempts: Int
        var sessionLanded: Int
        /// Attempts / landed on the current pair in this session.
        var pairAttempts: Int
        var pairLanded: Int
        /// "7/10" or "–", formatted by the app ("×12" in free mode).
        var score: String
        /// Free mode: only landings count, no Raté button. Optional so older states still decode.
        var free: Bool?

        var hasPair: Bool { trickId != nil && stance != nil }
        var isFree: Bool { free ?? false }
    }

    var sessionId: String
}

// MARK: - Tap queue

struct LiveTap: Codable, Equatable {
    var id: String
    var sessionId: String
    var landed: Bool
    var timestamp: Double
    var trickId: String?
    var stance: String?
    var source: String?
    /// Undo entry: id of the tap to cancel (attempt "tap-<undoes>"). nil for a normal tap.
    var undoes: String?
}

@available(iOS 16.1, *)
struct LiveBase: Codable {
    var sessionId: String
    var state: TrickTrackSessionAttributes.ContentState
}

enum TapQueue {
    static let key = "pendingTaps"
    static let baseKey = "liveBase"
    static let lock = NSLock()
    /// Taps removed from the queue by an undo (in-process). If the app had already peeked them, its ack names
    /// them: an undo entry is queued then, so the attempt it just stored gets deleted (see ack).
    private static var removedByUndo: [String: LiveTap] = [:]

    static var defaults: UserDefaults? { UserDefaults(suiteName: trickTrackAppGroup) }

    private static func read(_ d: UserDefaults) -> [LiveTap] {
        guard let s = d.string(forKey: key), let data = s.data(using: .utf8) else { return [] }
        return (try? JSONDecoder().decode([LiveTap].self, from: data)) ?? []
    }

    private static func write(_ taps: [LiveTap], _ d: UserDefaults) {
        if taps.isEmpty { d.removeObject(forKey: key); return }
        guard let data = try? JSONEncoder().encode(taps), let s = String(data: data, encoding: .utf8) else { return }
        d.set(s, forKey: key)
    }

    static func append(_ tap: LiveTap) {
        guard let d = defaults else { return }
        lock.lock(); defer { lock.unlock() }
        write(read(d) + [tap], d)
    }

    static func peek() -> [LiveTap] {
        guard let d = defaults else { return [] }
        lock.lock(); defer { lock.unlock() }
        return read(d)
    }

    /// Removes the given taps (after the app stored them). Returns true when undo entries were queued for taps
    /// the app stored although an undo removed them meanwhile (caller should announce 'tapsAvailable').
    @discardableResult
    static func ack(_ ids: Set<String>) -> Bool {
        guard let d = defaults else { return false }
        lock.lock(); defer { lock.unlock() }
        var taps = read(d).filter { !ids.contains($0.id) }
        let late = ids.compactMap { removedByUndo.removeValue(forKey: $0) }
        for tap in late { taps.append(undoEntry(for: tap)) }
        write(taps, d)
        return !late.isEmpty
    }

    static func contains(_ id: String) -> Bool { peek().contains { $0.id == id } }

    private static func undoEntry(for tap: LiveTap) -> LiveTap {
        LiveTap(id: "undo-\(tap.id)", sessionId: tap.sessionId, landed: tap.landed,
                timestamp: (Date().timeIntervalSince1970 * 1000).rounded(),
                trickId: tap.trickId, stance: tap.stance, source: tap.source, undoes: tap.id)
    }

    /// Cancels a tap: removed from the queue if it is still there, otherwise an undo entry is queued
    /// (`fallback` describes the tap: the app already stored it). Returns false when nothing changed.
    @discardableResult
    static func undo(_ id: String, fallback: LiveTap) -> Bool {
        guard let d = defaults else { return false }
        lock.lock(); defer { lock.unlock() }
        var taps = read(d)
        if let i = taps.firstIndex(where: { $0.id == id && $0.undoes == nil }) {
            removedByUndo[id] = taps.remove(at: i)
            if removedByUndo.count > 100 { removedByUndo.removeAll() }
        } else {
            let entry = undoEntry(for: fallback)
            if taps.contains(where: { $0.id == entry.id }) { return false }
            taps.append(entry)
        }
        write(taps, d)
        return true
    }

    /// Returns and clears the queue in one step.
    static func drain() -> [LiveTap] {
        guard let d = defaults else { return [] }
        lock.lock(); defer { lock.unlock() }
        let taps = read(d)
        write([], d)
        return taps
    }

    @available(iOS 16.1, *)
    static func loadBase() -> LiveBase? {
        guard let s = defaults?.string(forKey: baseKey), let data = s.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(LiveBase.self, from: data)
    }

    @available(iOS 16.1, *)
    static func saveBase(_ base: LiveBase?) {
        guard let d = defaults else { return }
        guard let base, let data = try? JSONEncoder().encode(base), let s = String(data: data, encoding: .utf8) else {
            d.removeObject(forKey: baseKey)
            return
        }
        d.set(s, forKey: baseKey)
    }

    /// Base state plus the taps still waiting for the app (optimistic tallies).
    @available(iOS 16.1, *)
    static func display(_ base: LiveBase) -> TrickTrackSessionAttributes.ContentState {
        var s = base.state
        for tap in peek() where tap.sessionId == base.sessionId {
            let n = tap.undoes == nil ? 1 : -1
            s.sessionAttempts += n
            if tap.landed { s.sessionLanded += n }
            if tap.trickId == s.trickId && tap.stance == s.stance {
                s.pairAttempts += n
                if tap.landed { s.pairLanded += n }
            }
        }
        s.sessionAttempts = max(0, s.sessionAttempts)
        s.sessionLanded = max(0, min(s.sessionLanded, s.sessionAttempts))
        s.pairAttempts = max(0, s.pairAttempts)
        s.pairLanded = max(0, min(s.pairLanded, s.pairAttempts))
        return s
    }
}

// MARK: - Activities

#if canImport(ActivityKit)
@available(iOS 16.2, *)
enum LiveActivities {
    /// Pushes base + pending taps to the activity of the base's session.
    static func refresh() async {
        guard let base = TapQueue.loadBase() else { return }
        let state = TapQueue.display(base)
        for activity in Activity<TrickTrackSessionAttributes>.activities where activity.attributes.sessionId == base.sessionId {
            await activity.update(ActivityContent(state: state, staleDate: nil))
        }
    }
}
#endif

// MARK: - Intent (Posé / Raté buttons)

#if canImport(AppIntents)
/// Lock Screen / Dynamic Island button. Compiled in both targets: the system then runs it in the app process,
/// so the in-process lock and the notification to the LiveSession plugin both work.
@available(iOS 17.0, *)
struct LogAttemptIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Log attempt"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Landed")
    var landed: Bool

    @Parameter(title: "Session")
    var sessionId: String

    init() {}

    init(landed: Bool, sessionId: String) {
        self.landed = landed
        self.sessionId = sessionId
    }

    func perform() async throws -> some IntentResult {
        guard let base = TapQueue.loadBase(), base.sessionId == sessionId, base.state.hasPair else { return .result() }
        TapQueue.append(LiveTap(
            id: UUID().uuidString, sessionId: sessionId, landed: landed,
            timestamp: (Date().timeIntervalSince1970 * 1000).rounded(),
            trickId: base.state.trickId, stance: base.state.stance, source: "lock"))
        await LiveActivities.refresh()
        await MainActor.run { NotificationCenter.default.post(name: .trickTrackTapsAvailable, object: nil) }
        return .result()
    }
}
#endif
