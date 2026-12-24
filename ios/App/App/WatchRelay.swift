import Foundation
import WatchConnectivity

/// iPhone side of the Apple Watch app (TrickTrackWatch). Protocol: ios/App/Shared/WatchProtocol.swift.
/// - Pushes the live state (base state of the Live Activity + taps still queued) to the watch whenever
///   LiveSessionPlugin.start/update/end runs, and after every watch event.
/// - Turns watch taps into the same App Group "pendingTaps" queue as the Lock Screen buttons, then announces
///   'tapsAvailable' (LiveSessionPlugin forwards it to JS). Nothing leaves the phone/watch pair.
/// Activated at launch (AppDelegate) so queued transferUserInfo events are delivered even before the web view.
final class WatchRelay: NSObject, WCSessionDelegate {
    static let shared = WatchRelay()

    private let queue = DispatchQueue(label: "tricktrack.watchrelay")
    /// Watch events already handled (dedupe: sendMessage may also arrive as transferUserInfo) — newest last.
    private var processed: [String] = []
    /// Taps cancelled by an undo: dropped if they arrive (again) later.
    private var cancelled: Set<String> = []

    private var session: WCSession? { WCSession.isSupported() ? WCSession.default : nil }

    func activate() {
        guard let session else { return }
        session.delegate = self
        session.activate()
    }

    // MARK: State → watch

    private func currentState() -> WatchLiveState {
        var state = WatchLiveState.inactive
        if #available(iOS 16.1, *), let base = TapQueue.loadBase() {
            let s = TapQueue.display(base)
            state = WatchLiveState(
                active: true, sessionId: base.sessionId, trick: s.trick, trickId: s.trickId, stance: s.stance,
                sessionAttempts: s.sessionAttempts, sessionLanded: s.sessionLanded,
                pairAttempts: s.pairAttempts, pairLanded: s.pairLanded, score: s.score, processed: [], free: s.free)
        }
        state.processed = queue.sync { processed }
        return state
    }

    private func payload() -> [String: Any] {
        guard let data = WatchWire.encode(currentState()) else { return [:] }
        return [WatchWire.stateKey: data]
    }

    /// Sends the current state: applicationContext (delivered at the watch's next launch) and, when the watch
    /// app is reachable, a message for an instant refresh.
    func pushState() {
        guard let session, session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
        let context = payload()
        try? session.updateApplicationContext(context)
        if session.isReachable {
            session.sendMessage(context, replyHandler: nil, errorHandler: nil)
        }
    }

    // MARK: Watch → queue

    /// Returns true when the queue changed.
    private func handle(_ event: WatchEvent) -> Bool {
        let fresh: Bool = queue.sync {
            if processed.contains(event.id) { return false }
            processed.append(event.id)
            if processed.count > 30 { processed.removeFirst(processed.count - 30) }
            return true
        }
        guard fresh else { return false }
        switch event.kind {
        case .tap:
            if queue.sync(execute: { cancelled.contains(event.id) }) { return false }
            guard #available(iOS 16.1, *), let base = TapQueue.loadBase(), base.sessionId == event.sessionId else { return false }
            let trickId = event.trickId ?? base.state.trickId
            let stance = event.stance ?? base.state.stance
            guard trickId != nil, stance != nil else { return false }
            TapQueue.append(LiveTap(
                id: event.id, sessionId: event.sessionId, landed: event.landed, timestamp: event.timestamp,
                trickId: trickId, stance: stance, source: "watch"))
            return true
        case .undo:
            guard let target = event.target else { return false }
            // The tap may still be on its way (message vs userInfo): drop it if it shows up later.
            queue.sync {
                if cancelled.count > 500 { cancelled.removeAll() }
                cancelled.insert(target)
            }
            return TapQueue.undo(target, fallback: LiveTap(
                id: target, sessionId: event.sessionId, landed: event.landed, timestamp: event.timestamp,
                trickId: event.trickId, stance: event.stance, source: "watch"))
        }
    }

    private func receive(_ message: [String: Any]) -> [String: Any] {
        if let event = WatchWire.decode(WatchEvent.self, message[WatchWire.eventKey]), handle(event) {
            if #available(iOS 16.2, *) {
                Task { await LiveActivities.refresh() }
            }
            DispatchQueue.main.async { NotificationCenter.default.post(name: .trickTrackTapsAvailable, object: nil) }
            let reply = payload()
            // Other copies of the state (context) follow; the reply already refreshes the sender.
            if let session, session.activationState == .activated { try? session.updateApplicationContext(reply) }
            return reply
        }
        return payload()
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated { pushState() }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        session.activate() // switched to another watch
    }

    func sessionWatchStateDidChange(_ session: WCSession) { pushState() }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        _ = receive(message)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        replyHandler(receive(message))
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        _ = receive(userInfo)
    }
}
