// What crosses the Swift ↔ JavaScript line for the running session: Foundation only, so it is tested on macOS
// without a simulator (`npm run test:swift`). Compiled in the App and TrickTrackWidget targets.
// The JSON examples both sides must agree on: contract/live-session.json (JS side: src/contract.test.ts).

import Foundation

/// State shown by the Live Activity (`LiveActivityState` in src/liveTaps.ts).
struct LiveContentState: Codable, Hashable {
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

/// Last state pushed by the app for the running session.
struct LiveBase: Codable {
    var sessionId: String
    var state: LiveContentState
}

/// A tap waiting for the app (`QueuedTap` in src/watchTaps.ts). Format: see LiveSessionShared.swift.
struct LiveTap: Codable, Equatable {
    var id: String
    var sessionId: String
    var landed: Bool
    var timestamp: Double
    var trickId: String?
    var stance: String?
    var source: String?
    /// Mode when the rider tapped: free (true) or exam (false). nil on taps queued by an older version.
    var free: Bool?
    /// Undo entry: id of the tap to cancel (attempt "tap-<undoes>"). nil for a normal tap.
    var undoes: String?

    /// The JSON object handed to JavaScript. Built from Codable: a new field cannot be forgotten here.
    var jsObject: [String: Any] {
        guard let data = try? JSONEncoder().encode(self) else { return [:] }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    /// Tap received from the watch, or nil when no pair is known for it.
    /// It may arrive after its session ended, or during the next one (watch out of reach): it keeps its own
    /// session, and only borrows the pair and mode of `base` when both are about the same session.
    static func fromWatch(id: String, sessionId: String, landed: Bool, timestamp: Double,
                          trickId: String?, stance: String?, free: Bool?, base: LiveBase?) -> LiveTap? {
        let state = base?.sessionId == sessionId ? base?.state : nil
        guard let trickId = trickId ?? state?.trickId, let stance = stance ?? state?.stance else { return nil }
        return LiveTap(id: id, sessionId: sessionId, landed: landed, timestamp: timestamp,
                       trickId: trickId, stance: stance, source: "watch", free: free ?? state?.free)
    }
}
