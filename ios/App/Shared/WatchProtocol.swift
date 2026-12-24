// Shared by the App target (WatchRelay) and the TrickTrackWatch app (both compile this file).
//
// ── iPhone → Watch ────────────────────────────────────────────────────────────────────────────────
// applicationContext (and sendMessage when the watch is reachable, and the reply to every watch message):
//   ["state": Data]  JSON of WatchLiveState.
//   active == false: no running session ("Lance une session sur l'iPhone").
//   processed: ids of the latest watch events the phone has handled, so the watch can drop its optimistic
//   copies of them (its display = state + events not processed yet).
//
// ── Watch → iPhone ────────────────────────────────────────────────────────────────────────────────
// sendMessage when reachable, transferUserInfo otherwise (a failed sendMessage falls back to transferUserInfo):
//   ["event": Data]  JSON of WatchEvent. ["hello": true] asks for the current state (in the reply).
//   kind "tap":  becomes a LiveTap { id: event.id, source: "watch" } appended to the App Group "pendingTaps"
//                queue (see LiveSessionShared.swift), then 'tapsAvailable' fires. Same id twice: ignored.
//                It may arrive after its session ended (watch out of reach): the app still counts it there.
//   kind "undo": target = id of the tap to cancel.
//                - tap still in the queue: removed from it, nothing reaches the app's database;
//                - tap already taken by the app: an undo entry { id: event.id, undoes: target, landed/trickId/
//                  stance of the cancelled tap } is queued; the app deletes the attempt "tap-<target>".
//                - tap never received: remembered, the tap is dropped if it arrives later.

import Foundation

struct WatchLiveState: Codable, Equatable {
    var active: Bool
    var sessionId: String?
    /// "Kickflip R", formatted by the app.
    var trick: String
    var trickId: String?
    var stance: String?
    var sessionAttempts: Int
    var sessionLanded: Int
    var pairAttempts: Int
    var pairLanded: Int
    /// "7/10" or "–".
    var score: String
    var processed: [String]
    /// Free mode: only landings count, no Raté button.
    var free: Bool? = nil

    var hasPair: Bool { trickId != nil && stance != nil }
    var isFree: Bool { free ?? false }

    static let inactive = WatchLiveState(
        active: false, sessionId: nil, trick: "", trickId: nil, stance: nil,
        sessionAttempts: 0, sessionLanded: 0, pairAttempts: 0, pairLanded: 0, score: "–", processed: [])
}

struct WatchEvent: Codable, Equatable {
    enum Kind: String, Codable { case tap, undo }
    var id: String
    var kind: Kind
    var sessionId: String
    var landed: Bool
    /// Milliseconds since 1970.
    var timestamp: Double
    var trickId: String?
    var stance: String?
    /// undo: the tap event being cancelled.
    var target: String?
    /// Mode shown when the rider tapped: free (true) or exam (false).
    var free: Bool? = nil
}

enum WatchWire {
    static let stateKey = "state"
    static let eventKey = "event"
    static let helloKey = "hello"

    static func encode<T: Encodable>(_ value: T) -> Data? { try? JSONEncoder().encode(value) }
    static func decode<T: Decodable>(_ type: T.Type, _ data: Any?) -> T? {
        guard let data = data as? Data else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}
