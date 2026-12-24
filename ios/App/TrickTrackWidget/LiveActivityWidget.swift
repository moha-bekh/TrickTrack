import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// Session Live Activity: Lock Screen banner and Dynamic Island, with Raté / Posé buttons
/// (LogAttemptIntent, ios/App/Shared/LiveSessionShared.swift). Texts come from Localizable.strings.
struct TrickTrackLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TrickTrackSessionAttributes.self) { context in
            LockScreenView(sessionId: context.attributes.sessionId, s: context.state)
                .activityBackgroundTint(Color.page)
                .activitySystemActionForegroundColor(Color.ink)
        } dynamicIsland: { context in
            let s = context.state
            let id = context.attributes.sessionId
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("live.session").font(.system(size: 11, weight: .semibold, design: .monospaced)).textCase(.uppercase)
                            .foregroundStyle(Color.page)
                        Text(s.trick).font(.system(size: 17, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(s.score).font(.system(size: 20, weight: .heavy).monospacedDigit())
                        Text(s.isFree ? "×\(s.pairLanded)" : "\(s.pairLanded)/\(s.pairAttempts)").font(.system(size: 12, weight: .semibold).monospacedDigit())
                            .foregroundStyle(.secondary)
                    }
                    .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if s.hasPair {
                        TapButtons(sessionId: id, dark: true, free: s.isFree)
                    } else {
                        Text("live.noTrick").font(.footnote).foregroundStyle(.secondary)
                    }
                }
            } compactLeading: {
                Text(s.trick).font(.system(size: 13, weight: .bold)).lineLimit(1).frame(maxWidth: 90)
                    .foregroundStyle(Color.page)
            } compactTrailing: {
                Text(s.isFree ? "×\(s.pairLanded)" : "\(s.pairLanded)/\(s.pairAttempts)").font(.system(size: 13, weight: .heavy).monospacedDigit())
            } minimal: {
                Text("\(s.pairLanded)").font(.system(size: 13, weight: .heavy).monospacedDigit()).foregroundStyle(Color.page)
            }
            .keylineTint(Color.page)
        }
    }
}

private struct LockScreenView: View {
    let sessionId: String
    let s: TrickTrackSessionAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Eyebrow(text: String(localized: "live.session"))
                    Text(s.trick).font(.system(size: 20, weight: .heavy)).foregroundStyle(Color.ink)
                        .lineLimit(1).minimumScaleFactor(0.7)
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(s.score).font(.system(size: 24, weight: .heavy).monospacedDigit()).foregroundStyle(Color.ink)
                    Text(s.isFree ? "live.freeTally \(s.sessionLanded)" : "live.tally \(s.sessionLanded) \(s.sessionAttempts)")
                        .font(.system(size: 12, weight: .semibold).monospacedDigit()).foregroundStyle(Color.inkSoft)
                }
            }
            if s.hasPair {
                TapButtons(sessionId: sessionId, dark: false, free: s.isFree)
            } else {
                Text("live.noTrick").font(.footnote.weight(.semibold)).foregroundStyle(Color.inkSoft)
            }
        }
        .padding(14)
    }
}

/// Two big buttons (one in free mode, where misses are not logged); each tap queues an attempt and bumps the tallies right away.
private struct TapButtons: View {
    let sessionId: String
    let dark: Bool
    let free: Bool

    var body: some View {
        HStack(spacing: 8) {
            if !free {
            Button(intent: LogAttemptIntent(landed: false, sessionId: sessionId)) {
                Label("live.missed", systemImage: "xmark")
                    .font(.system(size: 16, weight: .heavy))
                    .textCase(.uppercase)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .foregroundStyle(dark ? Color.white : Color.ink)
                    .background(dark ? Color.white.opacity(0.14) : Color.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(dark ? Color.clear : Color.line, lineWidth: 1))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text("live.missed.a11y"))
            }

            Button(intent: LogAttemptIntent(landed: true, sessionId: sessionId)) {
                Label("live.landed", systemImage: "checkmark")
                    .font(.system(size: 16, weight: .heavy))
                    .textCase(.uppercase)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .foregroundStyle(dark ? Color.ink : Color.white)
                    .background(dark ? Color.page : Color.ink, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text("live.landed.a11y"))
        }
    }
}

extension Color {
    static let line = Color(red: 138 / 255, green: 114 / 255, blue: 236 / 255)
}
