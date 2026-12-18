import Foundation
import UIKit
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Live Activity of the running session (Lock Screen + Dynamic Island) and the tap queue it feeds.
/// JS (src/liveActivity.ts):
///   isSupported() -> { supported, enabled }
///   start({ sessionId, state }) -> { started }     reuses the activity of the same session if any
///   update({ state })                              new base state for the running session
///   end()                                          ends every TrickTrack activity, clears the base state
///   drainTaps() -> { taps }                        read + clear, atomically
///   peekTaps() -> { taps } / ackTaps({ ids })      crash-safe variant: store, then acknowledge
///   listener "tapsAvailable" → { count }           app became active, or a button ran while the app was alive
/// Queue format: see ios/App/Shared/LiveSessionShared.swift. A tap carrying `undoes` is an UNDO entry from the
/// Apple Watch: delete the attempt "tap-<undoes>" instead of recording it.
/// Every start/update/end is mirrored to the Apple Watch (WatchRelay).
@objc(LiveSessionPlugin)
public class LiveSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveSessionPlugin"
    public let jsName = "LiveSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drainTaps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "peekTaps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ackTaps", returnType: CAPPluginReturnPromise),
    ]

    private var observers: [NSObjectProtocol] = []

    override public func load() {
        let center = NotificationCenter.default
        let fire: (Notification) -> Void = { [weak self] _ in self?.announce() }
        observers.append(center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main, using: fire))
        observers.append(center.addObserver(forName: .trickTrackTapsAvailable, object: nil, queue: .main, using: fire))
    }

    deinit { observers.forEach(NotificationCenter.default.removeObserver) }

    private func announce() {
        let count = TapQueue.peek().count
        if count > 0 { notifyListeners("tapsAvailable", data: ["count": count]) }
    }

    // MARK: Activity

    // iOS 17+: the widget extension that draws the activity (and its buttons) targets iOS 17.
    @objc func isSupported(_ call: CAPPluginCall) {
        if #available(iOS 17.0, *) {
            call.resolve(["supported": true, "enabled": ActivityAuthorizationInfo().areActivitiesEnabled])
        } else {
            call.resolve(["supported": false, "enabled": false])
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else { return call.resolve(["started": false]) }
        guard let sessionId = call.getString("sessionId"), let state = Self.state(call) else { return call.reject("Missing sessionId or state") }
        TapQueue.saveBase(LiveBase(sessionId: sessionId, state: state))
        WatchRelay.shared.pushState()
        let display = TapQueue.display(LiveBase(sessionId: sessionId, state: state))
        let content = ActivityContent(state: display, staleDate: nil)
        Task {
            let all = Activity<TrickTrackSessionAttributes>.activities
            for other in all where other.attributes.sessionId != sessionId {
                await other.end(nil, dismissalPolicy: .immediate)
            }
            if let current = all.first(where: { $0.attributes.sessionId == sessionId }) {
                await current.update(content)
                return call.resolve(["started": true])
            }
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return call.resolve(["started": false]) }
            do {
                _ = try Activity.request(attributes: TrickTrackSessionAttributes(sessionId: sessionId), content: content, pushType: nil)
                call.resolve(["started": true])
            } catch {
                call.resolve(["started": false])
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        guard let state = Self.state(call) else { return call.reject("Missing state") }
        guard let base = TapQueue.loadBase() else { return call.resolve() }
        TapQueue.saveBase(LiveBase(sessionId: base.sessionId, state: state))
        WatchRelay.shared.pushState()
        Task {
            await LiveActivities.refresh()
            call.resolve()
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else { return call.resolve() }
        TapQueue.saveBase(nil)
        WatchRelay.shared.pushState()
        Task {
            for activity in Activity<TrickTrackSessionAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            call.resolve()
        }
    }

    @available(iOS 16.1, *)
    private static func state(_ call: CAPPluginCall) -> TrickTrackSessionAttributes.ContentState? {
        guard let obj = call.getObject("state"),
              let data = try? JSONSerialization.data(withJSONObject: obj) else { return nil }
        return try? JSONDecoder().decode(TrickTrackSessionAttributes.ContentState.self, from: data)
    }

    // MARK: Taps

    @objc func drainTaps(_ call: CAPPluginCall) {
        call.resolve(["taps": TapQueue.drain().map(Self.js)])
    }

    @objc func peekTaps(_ call: CAPPluginCall) {
        call.resolve(["taps": TapQueue.peek().map(Self.js)])
    }

    @objc func ackTaps(_ call: CAPPluginCall) {
        let ids = (call.getArray("ids", String.self) ?? [])
        // No immediate refresh: the displayed tallies already include these taps; the app's next update()
        // brings the base state that counts them (refreshing now would briefly drop them).
        let late = TapQueue.ack(Set(ids))
        call.resolve()
        // But if the app dropped a tap (trick archived, session over), no update() follows: refresh a
        // little later so the Lock Screen and the watch stop counting it. Harmless when update() came.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            WatchRelay.shared.pushState()
            if #available(iOS 16.2, *) { Task { await LiveActivities.refresh() } }
        }
        // A watch undo removed a tap the app was storing: its undo entry is now queued.
        if late { DispatchQueue.main.async { NotificationCenter.default.post(name: .trickTrackTapsAvailable, object: nil) } }
    }

    private static func js(_ tap: LiveTap) -> JSObject {
        var o: JSObject = ["id": tap.id, "sessionId": tap.sessionId, "landed": tap.landed, "timestamp": tap.timestamp]
        if let v = tap.trickId { o["trickId"] = v }
        if let v = tap.stance { o["stance"] = v }
        if let v = tap.source { o["source"] = v }
        if let v = tap.undoes { o["undoes"] = v }
        return o
    }
}
