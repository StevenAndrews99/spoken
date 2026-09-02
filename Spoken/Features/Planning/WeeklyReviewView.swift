import SwiftUI
import SwiftData
import SpokenKit

/// The weekly review: what actually happened, then a few honest questions.
///
/// Numbers first, reflection second, and the reflection prompts are optional.
/// The report is a compact visual summary rather than a wall of statistics —
/// the point is to notice one or two things, not to audit yourself.
struct WeeklyReviewView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    @State private var review: WeeklyReview?
    @State private var snapshot = WeeklyReviewSnapshot()
    @State private var wheel = PersonalWheel(spokes: [], trackedEffort: 0)
    @State private var spokeColors: [UUID: PaletteToken] = [:]
    @State private var trend: SignalRatioTrend?
    @State private var timeByProject: [(name: String, token: PaletteToken, duration: TimeInterval)] = []
    @State private var answers: [ReviewPrompt: String] = [:]
    @State private var showsAllPrompts = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                header
                signalRatioSection
                headlineSection
                wheelSection
                if !timeByProject.isEmpty { timeSection }
                if !snapshot.stalledProjectNames.isEmpty || !snapshot.repeatedlyPostponedTitles.isEmpty {
                    noticeSection
                }
                reflectionSection
            }
            .padding(Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xxxl)
        }
        .background(Theme.Colors.background)
        .navigationTitle("Your week")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Finish", action: save).fontWeight(.semibold)
            }
        }
        .task { load() }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            Text(Format.weekLabel(DayMath().startOfWeek(Date())))
                .font(Theme.Typography.title)
                .foregroundStyle(Theme.Colors.textPrimary)
            MascotMessageView(message: "Let's see where your energy went.", expression: .thinking)
        }
    }

    private var signalRatioSection: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(snapshot.signalRatio.map { Format.percent($0) } ?? "—")
                            .font(.system(size: 40, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(Theme.Colors.textPrimary)
                        Text("Signal ratio")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                    }
                    Spacer(minLength: 0)
                    if let change = trend?.change, abs(change) >= 0.01 {
                        Label(
                            Format.percent(abs(change)),
                            systemImage: change > 0 ? "arrow.up.right" : "arrow.down.right"
                        )
                        .font(Theme.Typography.caption)
                        .foregroundStyle(change > 0 ? Theme.Colors.positive : Theme.Colors.textTertiary)
                    }
                }

                if let ratio = trend?.current {
                    Text(ratio.summary)
                        .font(Theme.Typography.callout)
                        .foregroundStyle(Theme.Colors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                if let recent = trend?.recent, recent.count > 1 {
                    HStack(alignment: .bottom, spacing: Theme.Spacing.s) {
                        ForEach(Array(recent.enumerated()), id: \.offset) { index, ratio in
                            VStack(spacing: Theme.Spacing.xxs) {
                                RoundedRectangle(cornerRadius: 3)
                                    .fill(index == recent.count - 1 ? PaletteToken.sage.color : PaletteToken.sage.color.opacity(0.35))
                                    .frame(height: max(4, 44 * (ratio.value ?? 0)))
                                Text(index == recent.count - 1 ? "now" : "\(recent.count - 1 - index)w")
                                    .font(.system(size: 9, design: .rounded))
                                    .foregroundStyle(Theme.Colors.textTertiary)
                            }
                            .frame(maxWidth: .infinity)
                        }
                    }
                    .frame(height: 60, alignment: .bottom)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Signal ratio over the last four weeks")
                }

                if snapshot.intentionalMinutes > 0 {
                    Text("\(Format.longDuration(snapshot.intentionalMinutes * 60)) of deliberate time isn't counted here — resting isn't noise.")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textTertiary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private var headlineSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "What happened")
            HStack(spacing: Theme.Spacing.m) {
                StatTile(value: "\(snapshot.meaningfulTasksCompleted)", label: "meaningful", token: .sage)
                StatTile(value: "\(snapshot.tasksCompleted)", label: "finished", token: .blue)
                StatTile(value: "\(Int(snapshot.focusMinutes / 60))h", label: "focused", token: .lavender)
            }
            HStack(spacing: Theme.Spacing.m) {
                StatTile(value: "\(snapshot.milestonesReached)", label: "milestones", token: .peach)
                StatTile(value: "\(snapshot.projectsProgressed)", label: "projects moved", token: .clay)
                StatTile(value: "+\(snapshot.experienceEarned)", label: "XP", token: .yellow)
            }
        }
    }

    private var wheelSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Where it went", subtitle: "Against what you said you wanted")
            Card {
                VStack(spacing: Theme.Spacing.l) {
                    WheelChart(wheel: wheel, size: 180, colors: spokeColors)
                        .frame(maxWidth: .infinity)
                    WheelLegend(wheel: wheel, colors: spokeColors)
                    if let neglected = wheel.mostNeglected {
                        Text("\(neglected.name) got the least of what you intended for it.")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private var timeSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "By project")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.m) {
                    ForEach(timeByProject.prefix(6), id: \.name) { entry in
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
                                progress: entry.duration / (timeByProject.first?.duration ?? 1),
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

    /// The things worth noticing, stated plainly and without reproach.
    private var noticeSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Worth noticing")
            Card {
                VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                    if !snapshot.stalledProjectNames.isEmpty {
                        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                            Label("Gone quiet", systemImage: "moon.zzz")
                                .font(Theme.Typography.sectionHeader)
                                .foregroundStyle(Theme.Colors.textSecondary)
                            Text(snapshot.stalledProjectNames.joined(separator: ", "))
                                .font(Theme.Typography.callout)
                                .foregroundStyle(Theme.Colors.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    if !snapshot.repeatedlyPostponedTitles.isEmpty {
                        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                            Label("Keeps getting pushed", systemImage: "arrow.turn.up.right")
                                .font(Theme.Typography.sectionHeader)
                                .foregroundStyle(Theme.Colors.textSecondary)
                            ForEach(snapshot.repeatedlyPostponedTitles, id: \.self) { title in
                                Text(title)
                                    .font(Theme.Typography.callout)
                                    .foregroundStyle(Theme.Colors.textPrimary)
                            }
                        }
                    }
                }
            }
        }
    }

    private var reflectionSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "A few questions", subtitle: "Answer any, skip the rest")
            ForEach(prompts, id: \.self) { prompt in
                Card {
                    VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                        Text(prompt.question)
                            .font(Theme.Typography.cardTitle)
                            .foregroundStyle(Theme.Colors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                        TextField("", text: binding(for: prompt), axis: .vertical)
                            .font(Theme.Typography.body)
                            .lineLimit(2...6)
                    }
                }
            }
            if !showsAllPrompts {
                Button("More questions") {
                    withAnimation(Theme.Motion.standard) { showsAllPrompts = true }
                }
                .buttonStyle(SoftButtonStyle(token: .slate))
            }
        }
    }

    private var prompts: [ReviewPrompt] {
        showsAllPrompts ? ReviewPrompt.allCases : ReviewPrompt.allCases.filter(\.isCore)
    }

    private func binding(for prompt: ReviewPrompt) -> Binding<String> {
        Binding(
            get: { answers[prompt] ?? "" },
            set: { answers[prompt] = $0 }
        )
    }

    private func load() {
        let planning = PlanningService(context: context)
        let created = planning.weeklyReview(for: Date(), createIfMissing: true)
        review = created
        snapshot = planning.snapshot(forWeekContaining: Date())
        created?.snapshot = snapshot

        for answer in created?.answers ?? [] {
            if let prompt = answer.prompt { answers[prompt] = answer.text }
        }

        let progress = ProgressService(context: context)
        let week = DayMath().week(containing: Date())
        wheel = progress.personalWheel(in: week)
        spokeColors = progress.spokeColors()
        trend = progress.signalRatioTrend()
        timeByProject = progress.timeByProject(in: week)
    }

    private func save() {
        guard let review else { return dismiss() }
        let planning = PlanningService(context: context)
        for (prompt, text) in answers where !text.trimmingCharacters(in: .whitespaces).isEmpty {
            planning.setAnswer(text, for: prompt, on: review)
        }
        let award = planning.completeWeeklyReview(review)
        try? context.save()

        model.celebrate(Celebration(
            title: "Week reviewed",
            message: "Worth the ten minutes.",
            experience: award.amount
        ))
        Haptics.light()
        dismiss()
    }
}
