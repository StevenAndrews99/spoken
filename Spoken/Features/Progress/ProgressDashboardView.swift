import SwiftUI
import SwiftData
import SpokenKit

/// Where your time and energy actually went.
///
/// The screen exists to make one distinction visible: activity is not progress.
/// So the numbers here are weighted by signal and by time, never by task count,
/// and everything the user deliberately set aside is excluded rather than
/// counted against them.
struct ProgressDashboardView: View {
    enum Period: String, CaseIterable {
        case week, month, quarter, year
        var title: String {
            switch self {
            case .week: return "Week"
            case .month: return "Month"
            case .quarter: return "Quarter"
            case .year: return "Year"
            }
        }
        var days: Int {
            switch self {
            case .week: return 7
            case .month: return 30
            case .quarter: return 91
            case .year: return 365
            }
        }
    }

    @Environment(\.modelContext) private var context

    @State private var period: Period = .week
    @State private var ratio = SignalRatio.empty
    @State private var trend: SignalRatioTrend?
    @State private var wheel = PersonalWheel(spokes: [], trackedEffort: 0)
    @State private var spokeColors: [UUID: PaletteToken] = [:]
    @State private var timeByProject: [(name: String, token: PaletteToken, duration: TimeInterval)] = []
    @State private var experience = ExperienceProfile(totalExperience: 0)
    @State private var streak = Streak.none
    @State private var achievements: [Achievement] = []
    @State private var focusHours: Double = 0
    @State private var completedCount = 0
    @State private var meaningfulCount = 0

    private var range: Range<Date> {
        let end = Date()
        let start = Calendar.current.date(byAdding: .day, value: -period.days, to: end) ?? end
        return start..<end
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                    picker
                    signalRatioCard
                    headline
                    wheelSection
                    if !timeByProject.isEmpty { projectSection }
                    levelSection
                    if !achievements.isEmpty { achievementSection }
                }
                .padding(Theme.Spacing.l)
                .padding(.bottom, Theme.Spacing.xxxl * 2)
            }
            .background(Theme.Colors.background)
            .navigationTitle("Progress")
            .task(id: period) { refresh() }
        }
    }

    private var picker: some View {
        Picker("Period", selection: $period) {
            ForEach(Period.allCases, id: \.self) { Text($0.title).tag($0) }
        }
        .pickerStyle(.segmented)
    }

    private var signalRatioCard: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ratio.percentage.map { "\($0)%" } ?? "—")
                            .font(.system(size: 44, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(Theme.Colors.textPrimary)
                        Text("Signal ratio")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                    }
                    Spacer(minLength: 0)
                    if let average = trend?.average {
                        VStack(alignment: .trailing, spacing: 2) {
                            Text(Format.percent(average))
                                .font(Theme.Typography.metricSmall)
                                .foregroundStyle(Theme.Colors.textSecondary)
                            Text("4-week average")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textTertiary)
                        }
                    }
                }

                Text(ratio.summary)
                    .font(Theme.Typography.callout)
                    .foregroundStyle(Theme.Colors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                if ratio.intentionalDuration > 0 {
                    Text("\(Format.longDuration(ratio.intentionalDuration)) of deliberate time sits outside this figure.")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textTertiary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Text("A direction, not a grade.")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
            }
        }
    }

    private var headline: some View {
        VStack(spacing: Theme.Spacing.m) {
            HStack(spacing: Theme.Spacing.m) {
                StatTile(value: "\(meaningfulCount)", label: "meaningful", token: .sage)
                StatTile(value: "\(completedCount)", label: "finished", token: .blue)
                StatTile(value: "\(Int(focusHours))h", label: "focused", token: .lavender)
            }
        }
    }

    private var wheelSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "Your wheel",
                subtitle: "Intended attention against actual attention"
            )
            Card {
                VStack(spacing: Theme.Spacing.l) {
                    WheelChart(wheel: wheel, size: 220, colors: spokeColors)
                        .frame(maxWidth: .infinity)
                    if wheel.hasData {
                        HStack {
                            Text("\(Int(wheel.alignmentScore))% aligned")
                                .font(Theme.Typography.metricSmall)
                                .foregroundStyle(Theme.Colors.textPrimary)
                            Spacer(minLength: 0)
                        }
                        WheelLegend(wheel: wheel, colors: spokeColors)
                        Text("Wedges reaching the dashed ring got the share you intended. This isn't about making them equal.")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textTertiary)
                            .fixedSize(horizontal: false, vertical: true)
                    } else {
                        Text("Complete some work with a role or life area attached and this fills in.")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private var projectSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Where the hours went")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.m) {
                    ForEach(timeByProject.prefix(8), id: \.name) { entry in
                        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                            HStack {
                                Text(entry.name)
                                    .font(Theme.Typography.callout)
                                    .foregroundStyle(Theme.Colors.textPrimary)
                                Spacer(minLength: Theme.Spacing.s)
                                Text(Format.duration(entry.duration))
                                    .font(Theme.Typography.caption)
                                    .monospacedDigit()
                                    .foregroundStyle(Theme.Colors.textSecondary)
                            }
                            ProgressBar(
                                progress: entry.duration / max(1, timeByProject.first?.duration ?? 1),
                                token: entry.token,
                                height: 4
                            )
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }

    private var levelSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Progress")
            Card {
                HStack(spacing: Theme.Spacing.l) {
                    ProgressRing(
                        progress: experience.levelProgress,
                        size: 64,
                        token: .yellow,
                        label: "\(experience.level)"
                    )
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        Text("Level \(experience.level)")
                            .font(Theme.Typography.cardTitle)
                            .foregroundStyle(Theme.Colors.textPrimary)
                        Text("\(experience.experienceRemaining) XP to the next")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                        if streak.current > 0 {
                            Label(
                                streak.current == 1 ? "1 day running" : "\(streak.current) days running",
                                systemImage: "flame"
                            )
                            .font(Theme.Typography.caption)
                            .foregroundStyle(PaletteToken.peach.color)
                        }
                        if streak.protectedDays > 0 {
                            Text("\(streak.protectedDays) rest \(streak.protectedDays == 1 ? "day" : "days") kept it going")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textTertiary)
                        }
                    }
                    Spacer(minLength: 0)
                }
            }
        }
    }

    private var achievementSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Marks along the way")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: Theme.Spacing.m) {
                    ForEach(achievements) { achievement in
                        VStack(spacing: Theme.Spacing.xs) {
                            Image(systemName: achievement.symbolName)
                                .font(.title2)
                                .foregroundStyle(PaletteToken.yellow.color)
                            Text(achievement.title)
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textPrimary)
                                .multilineTextAlignment(.center)
                        }
                        .frame(width: 110)
                        .padding(Theme.Spacing.m)
                        .background(PaletteToken.yellow.soft, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }

    private func refresh() {
        let service = ProgressService(context: context)
        let window = range

        ratio = service.signalRatio(in: window)
        trend = service.signalRatioTrend()
        wheel = service.personalWheel(in: window)
        spokeColors = service.spokeColors()
        timeByProject = service.timeByProject(in: window)
        focusHours = service.focusMinutes(in: window) / 60
        completedCount = service.count(of: .taskCompleted, in: window)

        let records = ActivityLog(context: context).records(in: window)
        meaningfulCount = records.filter { $0.kind == .taskCompleted && $0.signalBand.isMeaningful }.count

        let gamification = GamificationService(context: context)
        let profile = gamification.profile()
        experience = profile.experience
        streak = gamification.refreshStreak()
        achievements = profile.achievements.sorted { $0.unlockedAt > $1.unlockedAt }
    }
}
