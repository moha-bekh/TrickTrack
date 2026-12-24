import XCTest
@testable import TrickTrackShared

/// Swift side of contract/live-session.json (JS side: src/contract.test.ts).
final class ContractTests: XCTestCase {
    private func contract() throws -> [String: Any] {
        // <repo>/ios/App/Shared/Tests/ContractTests.swift → <repo>
        var root = URL(fileURLWithPath: #filePath)
        for _ in 0..<5 { root.deleteLastPathComponent() }
        let data = try Data(contentsOf: root.appendingPathComponent("contract/live-session.json"))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func decode<T: Decodable>(_ type: T.Type, _ object: Any) throws -> T {
        try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: object))
    }

    func testStatesFromTheAppLoseNothing() throws {
        let states = try XCTUnwrap(contract()["states"] as? [String: [String: Any]])
        XCTAssertFalse(states.isEmpty)
        for (name, json) in states {
            let state = try decode(LiveContentState.self, json)
            let again = try JSONSerialization.jsonObject(with: JSONEncoder().encode(state))
            XCTAssertEqual(again as? NSDictionary, json as NSDictionary, name)
        }
    }

    func testTapsReachJavaScriptWithEveryField() throws {
        let taps = try XCTUnwrap(contract()["taps"] as? [[String: Any]])
        XCTAssertFalse(taps.isEmpty)
        for json in taps {
            XCTAssertEqual(try decode(LiveTap.self, json).jsObject as NSDictionary, json as NSDictionary)
        }
    }

    // MARK: Watch taps

    private let base = LiveBase(sessionId: "now", state: LiveContentState(
        trick: "Ollie R", trickId: "ollie", stance: "regular", sessionAttempts: 0, sessionLanded: 0,
        pairAttempts: 0, pairLanded: 0, score: "–", free: false))

    private func tap(session: String, trickId: String?, stance: String?, free: Bool?, base: LiveBase?) -> LiveTap? {
        .fromWatch(id: "t", sessionId: session, landed: true, timestamp: 5, trickId: trickId, stance: stance, free: free, base: base)
    }

    func testLateTapKeepsItsSessionPairAndMode() {
        let expected = LiveTap(id: "t", sessionId: "before", landed: true, timestamp: 5,
                               trickId: "kickflip", stance: "fakie", source: "watch", free: true)
        XCTAssertEqual(tap(session: "before", trickId: "kickflip", stance: "fakie", free: true, base: nil), expected)
        XCTAssertEqual(tap(session: "before", trickId: "kickflip", stance: "fakie", free: true, base: base), expected)
    }

    func testLateTapNeverBorrowsFromAnotherSession() {
        XCTAssertNil(tap(session: "before", trickId: nil, stance: nil, free: nil, base: base))
        XCTAssertNil(tap(session: "before", trickId: "kickflip", stance: "fakie", free: nil, base: base)?.free)
    }

    func testTapOfTheRunningSessionIsCompletedFromItsState() {
        let t = tap(session: "now", trickId: nil, stance: nil, free: nil, base: base)
        XCTAssertEqual(t?.trickId, "ollie")
        XCTAssertEqual(t?.stance, "regular")
        XCTAssertEqual(t?.free, false)
    }

    func testEventFromAnOlderWatchAppStillDecodes() throws {
        let event = try decode(WatchEvent.self, ["id": "t", "kind": "tap", "sessionId": "s", "landed": true, "timestamp": 5])
        XCTAssertNil(event.free)
    }
}
