import SwiftUI

@main
struct TrickTrackWatchApp: App {
    @StateObject private var model = WatchModel()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(model)
        }
    }
}

/// Violet Ink (src/index.css).
enum Ink {
    static let page = Color(red: 0xa9 / 255, green: 0x94 / 255, blue: 0xff / 255)
    static let card = Color(red: 0xc8 / 255, green: 0xbb / 255, blue: 0xff / 255)
    static let ink = Color(red: 0x0b / 255, green: 0x0a / 255, blue: 0x10 / 255)
    static let line = Color(red: 0x8a / 255, green: 0x72 / 255, blue: 0xec / 255)
    static let missed = Color(red: 0xf0 / 255, green: 0x46 / 255, blue: 0x4c / 255)
    static let landed = Color(red: 0x22 / 255, green: 0xc5 / 255, blue: 0x5e / 255)
}

struct ContentView: View {
    @EnvironmentObject private var model: WatchModel

    var body: some View {
        NavigationStack {
            Group {
                if let state = model.display {
                    SessionView(state: state)
                } else {
                    NoSessionView()
                }
            }
            .foregroundStyle(Ink.ink)
            .containerBackground(Ink.page, for: .navigation)
        }
    }
}

struct NoSessionView: View {
    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Image(systemName: "iphone")
                    .font(.title2)
                    .accessibilityHidden(true)
                Text("watch.noSession.title")
                    .font(.headline)
                    .multilineTextAlignment(.center)
                Text("watch.noSession.body")
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .opacity(0.75)
            }
            .frame(maxWidth: .infinity)
            .padding(.top, 8)
        }
    }
}

struct SessionView: View {
    @EnvironmentObject private var model: WatchModel
    let state: WatchLiveState

    var body: some View {
        VStack(spacing: 6) {
            VStack(spacing: 2) {
                Text(state.hasPair ? state.trick : String(localized: "watch.pickTrick"))
                    .font(.headline)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                if state.hasPair {
                    Text(pairLine)
                        .font(.system(.caption2, design: .monospaced))
                        .textCase(.uppercase)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
            }
            .accessibilityElement(children: .combine)

            HStack(spacing: 6) {
                if !state.isFree {
                    TapButton(landed: false, enabled: state.hasPair) { model.tap(landed: false) }
                }
                TapButton(landed: true, enabled: state.hasPair) { model.tap(landed: true) }
            }
            .frame(maxHeight: .infinity)

            Text(state.isFree
                 ? String(localized: "watch.freeSession \(state.sessionLanded)")
                 : String(localized: "watch.session \(state.sessionLanded) \(state.sessionAttempts)"))
                .font(.system(.caption2, design: .monospaced))
                .textCase(.uppercase)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .padding(.horizontal, 4)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    model.undo()
                } label: {
                    Image(systemName: "arrow.uturn.backward")
                }
                .disabled(!model.canUndo)
                .accessibilityLabel(Text("watch.undo"))
            }
        }
    }

    private var pairLine: String {
        if state.isFree { return String(localized: "watch.freePair \(state.pairLanded) \(state.score)") }
        let pair = String(localized: "watch.pair \(state.pairLanded) \(state.pairAttempts)")
        return "\(pair) · \(String(localized: "watch.score \(state.score)"))"
    }
}

struct TapButton: View {
    let landed: Bool
    let enabled: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 2) {
                Image(systemName: landed ? "checkmark" : "xmark")
                    .font(.title3.weight(.bold))
                Text(landed ? "watch.landed" : "watch.missed")
                    .font(.system(.footnote, design: .rounded).weight(.heavy))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .foregroundStyle(Ink.ink)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .frame(minHeight: 44)
            .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(landed ? Ink.landed : Ink.missed))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Ink.ink, lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.4)
        .accessibilityLabel(Text(landed ? "watch.landed.a11y" : "watch.missed.a11y"))
        .accessibilityHint(Text("watch.tap.hint"))
    }
}
