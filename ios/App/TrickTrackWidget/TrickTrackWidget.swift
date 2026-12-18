import SwiftUI
import WidgetKit

/// Shared with the app through the App Group (see WidgetBridgePlugin in CapacitorView.swift).
let appGroup = "group.com.moha.tricktrack"

struct StreakPart: Codable {
    var streakWeeks: Int
    var streakLabel: String
    var statusLabel: String
    var safe: Bool
}

/// Written by the app (src/streak.ts, widgetSnapshot). Texts arrive already translated.
struct Snapshot: Codable {
    var streakWeeks: Int
    var streakLabel: String
    var statusLabel: String
    var safe: Bool
    var thisWeek: Int
    var streakTitle: String
    var nextTitle: String
    var nextName: String?
    var nextScore: String
    var medals: Int
    var medalsTotal: Int
    var medalsLabel: String
    var weekEndsAt: Double
    var rollover: StreakPart

    static let placeholder = Snapshot(
        streakWeeks: 3, streakLabel: "weeks", statusLabel: "1 session this week", safe: true, thisWeek: 1,
        streakTitle: "Streak", nextTitle: "Working on", nextName: "Kickflip R", nextScore: "4/10",
        medals: 1, medalsTotal: 7, medalsLabel: "Medals", weekEndsAt: 0,
        rollover: StreakPart(streakWeeks: 3, streakLabel: "weeks", statusLabel: "Skate this week to keep it", safe: false))

    static func load() -> Snapshot? {
        guard let json = UserDefaults(suiteName: appGroup)?.string(forKey: "snapshot"),
              let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Snapshot.self, from: data)
    }

    /// The same snapshot once the week is over (the streak is then decided without opening the app).
    var rolledOver: Snapshot {
        var s = self
        s.streakWeeks = rollover.streakWeeks
        s.streakLabel = rollover.streakLabel
        s.statusLabel = rollover.statusLabel
        s.safe = rollover.safe
        s.thisWeek = 0
        return s
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let snapshot: Snapshot?
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: .now, snapshot: .placeholder) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: .now, snapshot: Snapshot.load() ?? .placeholder))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        guard let s = Snapshot.load() else {
            return completion(Timeline(entries: [Entry(date: .now, snapshot: nil)], policy: .never))
        }
        let weekEnd = Date(timeIntervalSince1970: s.weekEndsAt / 1000)
        var entries = [Entry(date: .now, snapshot: weekEnd > .now ? s : s.rolledOver)]
        if weekEnd > .now { entries.append(Entry(date: weekEnd, snapshot: s.rolledOver)) }
        completion(Timeline(entries: entries, policy: .never))
    }
}

// MARK: - Look (Violet Ink)

extension Color {
    static let page = Color(red: 169 / 255, green: 148 / 255, blue: 255 / 255)
    static let card = Color(red: 200 / 255, green: 187 / 255, blue: 255 / 255)
    static let ink = Color(red: 11 / 255, green: 10 / 255, blue: 16 / 255)
    static let inkSoft = Color(red: 42 / 255, green: 35 / 255, blue: 64 / 255)
}

struct Eyebrow: View {
    let text: String
    var body: some View {
        Text(text.uppercased())
            .font(.system(size: 11, weight: .semibold, design: .monospaced))
            .tracking(1.2)
            .foregroundStyle(Color.inkSoft)
            .lineLimit(1)
    }
}

struct StreakBlock: View {
    let s: Snapshot
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Eyebrow(text: s.streakTitle)
            Spacer(minLength: 0)
            Text("\(s.streakWeeks)")
                .font(.system(size: 52, weight: .heavy).monospacedDigit())
                .foregroundStyle(Color.ink)
                .minimumScaleFactor(0.6)
                .lineLimit(1)
            Text(s.streakLabel)
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Color.ink)
            Text(s.statusLabel)
                .font(.system(size: 12, weight: s.safe ? .medium : .bold))
                .foregroundStyle(s.safe ? Color.inkSoft : Color.ink)
                .lineLimit(2)
                .padding(.top, 2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct WidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry

    var body: some View {
        let s = entry.snapshot ?? .placeholder
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: -2) {
                    Text("\(s.streakWeeks)").font(.system(size: 22, weight: .heavy).monospacedDigit())
                    Image(systemName: "calendar").font(.system(size: 10, weight: .bold))
                }
            }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("\(s.streakTitle) · \(s.streakWeeks) \(s.streakLabel)").font(.headline).lineLimit(1)
                Text(s.statusLabel).font(.caption).lineLimit(1)
                if let next = s.nextName { Text("\(next) · \(s.nextScore)").font(.caption).lineLimit(1) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .systemMedium:
            HStack(spacing: 12) {
                StreakBlock(s: s)
                VStack(alignment: .leading, spacing: 6) {
                    Eyebrow(text: s.nextTitle)
                    if let next = s.nextName {
                        Text(next).font(.system(size: 17, weight: .bold)).foregroundStyle(Color.ink).lineLimit(2)
                        Text(s.nextScore).font(.system(size: 22, weight: .heavy).monospacedDigit()).foregroundStyle(Color.ink)
                    } else {
                        Text("—").font(.system(size: 17, weight: .bold)).foregroundStyle(Color.inkSoft)
                    }
                    Spacer(minLength: 0)
                    Text("\(s.medalsLabel) \(s.medals)/\(s.medalsTotal)")
                        .font(.system(size: 12, weight: .bold).monospacedDigit())
                        .foregroundStyle(Color.ink)
                }
                .padding(12)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background(Color.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
        default:
            StreakBlock(s: s)
        }
    }
}

struct TrickTrackWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TrickTrackWidget", provider: Provider()) { entry in
            WidgetView(entry: entry)
                .containerBackground(for: .widget) { Color.page }
        }
        .configurationDisplayName("TrickTrack")
        .description(Text("widget.description"))
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

@main
struct TrickTrackWidgetBundle: WidgetBundle {
    var body: some Widget {
        TrickTrackWidget()
        TrickTrackLiveActivity()
    }
}
