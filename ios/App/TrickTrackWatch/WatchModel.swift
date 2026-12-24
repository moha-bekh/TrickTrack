import Foundation
import WatchConnectivity
import WatchKit

/// Watch side of the session link (protocol: ios/App/Shared/WatchProtocol.swift).
/// Shows the state pushed by the iPhone plus the events it has not handled yet (optimistic tallies),
/// sends taps / undos (sendMessage when reachable, transferUserInfo otherwise) and keeps them across launches.
@MainActor
final class WatchModel: NSObject, ObservableObject {
    /// Last state from the iPhone (nil until the first one arrives).
    @Published private(set) var state: WatchLiveState?
    /// Events sent but not yet in `state.processed`.
    @Published private(set) var pending: [WatchEvent] = []
    /// Taps of the current session that can still be undone (newest last).
    @Published private(set) var history: [WatchEvent] = []
    /// Events waiting for the WCSession to activate.
    private var outbox: [WatchEvent] = []

    private let store = UserDefaults.standard
    private enum Key { static let state = "watch.state", pending = "watch.pending", history = "watch.history" }

    override init() {
        super.init()
        state = WatchWire.decode(WatchLiveState.self, store.data(forKey: Key.state))
        pending = WatchWire.decode([WatchEvent].self, store.data(forKey: Key.pending)) ?? []
        history = WatchWire.decode([WatchEvent].self, store.data(forKey: Key.history)) ?? []
        // Events from a previous launch whose delivery is unknown: resend (the iPhone ignores duplicates).
        outbox = pending
        if WCSession.isSupported() {
            WCSession.default.delegate = self
            WCSession.default.activate()
        }
    }

    // MARK: Display

    /// State to show: the iPhone's plus the events it has not handled yet.
    var display: WatchLiveState? {
        guard var s = state, s.active else { return nil }
        for e in pending where e.sessionId == s.sessionId {
            let n = e.kind == .tap ? 1 : -1
            s.sessionAttempts += n
            if e.landed { s.sessionLanded += n }
            if e.trickId == s.trickId && e.stance == s.stance {
                s.pairAttempts += n
                if e.landed { s.pairLanded += n }
            }
        }
        s.sessionAttempts = max(0, s.sessionAttempts)
        s.sessionLanded = max(0, min(s.sessionLanded, s.sessionAttempts))
        s.pairAttempts = max(0, s.pairAttempts)
        s.pairLanded = max(0, min(s.pairLanded, s.pairAttempts))
        return s
    }

    var canUndo: Bool {
        guard let s = display, let last = history.last else { return false }
        return last.sessionId == s.sessionId
    }

    // MARK: Actions

    func tap(landed: Bool) {
        guard let s = display, let sessionId = s.sessionId, s.hasPair else { return }
        let event = WatchEvent(
            id: UUID().uuidString, kind: .tap, sessionId: sessionId, landed: landed,
            timestamp: (Date().timeIntervalSince1970 * 1000).rounded(), trickId: s.trickId, stance: s.stance, target: nil, free: s.isFree)
        history.append(event)
        if history.count > 50 { history.removeFirst(history.count - 50) }
        WKInterfaceDevice.current().play(landed ? .success : .failure)
        enqueue(event)
    }

    func undo() {
        guard canUndo, let last = history.popLast() else { return }
        let event = WatchEvent(
            id: UUID().uuidString, kind: .undo, sessionId: last.sessionId, landed: last.landed,
            timestamp: (Date().timeIntervalSince1970 * 1000).rounded(), trickId: last.trickId, stance: last.stance,
            target: last.id, free: last.free)
        WKInterfaceDevice.current().play(.click)
        enqueue(event)
    }

    private func enqueue(_ event: WatchEvent) {
        pending.append(event)
        save()
        send(event)
    }

    // MARK: Transport

    private func send(_ event: WatchEvent) {
        let session = WCSession.default
        guard WCSession.isSupported(), session.activationState == .activated else {
            outbox.append(event)
            return
        }
        guard let data = WatchWire.encode(event) else { return }
        let message: [String: Any] = [WatchWire.eventKey: data]
        if session.isReachable {
            session.sendMessage(message, replyHandler: { [weak self] reply in
                let state = reply[WatchWire.stateKey] as? Data
                Task { @MainActor in self?.receive(state) }
            }, errorHandler: { _ in
                // Not delivered (or not sure): queued delivery; the iPhone drops duplicates by id.
                WCSession.default.transferUserInfo(message)
            })
        } else {
            session.transferUserInfo(message)
        }
    }

    private func flush() {
        let events = outbox
        outbox = []
        events.forEach(send)
        let session = WCSession.default
        if session.isReachable {
            session.sendMessage([WatchWire.helloKey: true], replyHandler: { [weak self] reply in
                let state = reply[WatchWire.stateKey] as? Data
                Task { @MainActor in self?.receive(state) }
            }, errorHandler: nil)
        }
    }

    fileprivate func receive(_ data: Data?) {
        guard let next = WatchWire.decode(WatchLiveState.self, data) else { return }
        let done = Set(next.processed)
        pending.removeAll { done.contains($0.id) }
        if !next.active {
            pending.removeAll()
            history.removeAll()
        } else if let id = next.sessionId {
            pending.removeAll { $0.sessionId != id }
            history.removeAll { $0.sessionId != id }
        }
        state = next
        save()
    }

    private func save() {
        store.set(WatchWire.encode(state), forKey: Key.state)
        store.set(WatchWire.encode(pending), forKey: Key.pending)
        store.set(WatchWire.encode(history), forKey: Key.history)
    }
}

extension WatchModel: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        let context = session.receivedApplicationContext[WatchWire.stateKey] as? Data
        Task { @MainActor in
            if state == .activated {
                self.receive(context)
                self.flush()
            }
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        let data = applicationContext[WatchWire.stateKey] as? Data
        Task { @MainActor in self.receive(data) }
    }

    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        let data = message[WatchWire.stateKey] as? Data
        Task { @MainActor in self.receive(data) }
    }

    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        guard session.isReachable else { return }
        Task { @MainActor in self.flush() }
    }
}
