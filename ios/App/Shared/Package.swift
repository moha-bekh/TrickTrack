// swift-tools-version:5.9
// Only for tests on macOS (`npm run test:swift`): the Xcode project compiles these files directly.
import PackageDescription

let package = Package(
    name: "TrickTrackShared",
    platforms: [.macOS(.v13)],
    targets: [
        .target(name: "TrickTrackShared", path: ".", exclude: ["Tests", "LiveSessionShared.swift"],
                sources: ["LiveSessionWire.swift", "WatchProtocol.swift"]),
        .testTarget(name: "TrickTrackSharedTests", dependencies: ["TrickTrackShared"], path: "Tests"),
    ]
)
