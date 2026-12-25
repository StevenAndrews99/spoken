import SwiftUI
import SwiftData
import SpokenKit

/// Guided weekly planning.
///
/// A single scrolling flow rather than a wizard: people abandon multi-screen
/// wizards, and every step here is skippable. What the app contributes is the
/// review material — last week's numbers, what stalled, what is due — so the
/// user only has to make choices.
struct WeeklyPlanningView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppModel.self) private var model
    @Environment(CalendarService.self) private var calendarService
    @Environment(\.dismiss) private var dismiss

    @Query private var allTasks: [TaskItem]
    @Query private var projects: [Project]
    @Query private var goals: [Goal]

    @State private var plan: WeeklyPlan?
    @State private var intention = ""
    @State private var outcomes: [String] = ["", "", ""]
    @State private var focusProjects: Set<UUID> = []
    @State private var lastWeek: WeeklyReviewSnapshot?
    @State private var capacity: CapacityReport?
    @State private var upcoming: [TaskItem] = []
    @State private var stalled: [Project] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                header
                if lastWeek != nil { lastWeekSection }
                outcomesSection
                projectSection
                goalSection
                if !upcoming.isEmpty { deadlineSection }
                if !stalled.isEmpty { stalledSection }
                intentionSection
            }
            .padding(Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xxxl)
        }
        .background(Theme.Colors.background)
        .navigationTitle("This week")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Done", action: save).fontWeight(.semibold)
            }
        }
        .task { load() }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            Text(Format.weekLabel(DayMath().startOfWeek(Date())))
                .font(Theme.Typography.title)
                .foregroundStyle(Theme.Colors.textPrimary)
            if let capacity {
                Text(capacity.summary)
                    .font(Theme.Typography.callout)
                    .foregroundStyle(capacity.isOvercommitted ? PaletteToken.peach.color : Theme.Colors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var lastWeekSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Last week")
            Card {
                HStack(spacing: Theme.Spacing.m) {
                    if let ratio = lastWeek?.signalRatio {
                        StatTile(value: Format.percent(ratio), label: "signal ratio", token: .sage)
                    }
                    StatTile(value: "\(lastWeek?.tasksCompleted ?? 0)", label: "finished", token: .blue)
                    StatTile(value: "\(Int((lastWeek?.focusMinutes ?? 0) / 60))h", label: "focused", token: .lavender)
                }
            }
        }
    }

    private var outcomesSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "Top outcomes",
                subtitle: "If only these happened, would the week have been worth it?"
            )
            Card {
                VStack(spacing: Theme.Spacing.m) {
                    ForEach(0..<3, id: \.self) { index in
                        HStack(spacing: Theme.Spacing.m) {
                            Text("\(index + 1)")
                                .font(Theme.Typography.metricSmall)
                                .foregroundStyle(Theme.Colors.textTertiary)
                                .frame(width: 20)
                            TextField("Outcome", text: $outcomes[index], axis: .vertical)
                                .font(Theme.Typography.body)
                                .lineLimit(1...3)
                        }
                        .frame(minHeight: 44)
                    }
                }
            }
        }
    }

    private var projectSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Where the work goes", subtitle: "Pick the projects that get real time")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.s) {
                    ForEach(projects.filter { $0.status.isLive }) { project in
                        Button {
                            focusProjects.formSymmetricDifference([project.id])
                            Haptics.selection()
                        } label: {
                            HStack(spacing: Theme.Spacing.m) {
                                Image(systemName: focusProjects.contains(project.id) ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(focusProjects.contains(project.id) ? project.colorToken.color : Theme.Colors.textTertiary)
                                Text(project.name)
                                    .font(Theme.Typography.callout)
                                    .foregroundStyle(Theme.Colors.textPrimary)
                                Spacer(minLength: 0)
                                MomentumIndicator(state: project.momentumState, showsLabel: false)
                            }
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(focusProjects.contains(project.id) ? .isSelected : [])
                    }
                }
            }
        }
    }

    /// Goals appear with their reason attached. It is the moment the "why" is
    /// most useful and the moment it is most often forgotten.
    private var goalSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "What it's all for")
            ForEach(goals.filter { $0.status == .active }.prefix(3)) { goal in
                Card {
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        HStack {
                            Text(goal.title)
                                .font(Theme.Typography.cardTitle)
                                .foregroundStyle(Theme.Colors.textPrimary)
                            Spacer(minLength: Theme.Spacing.s)
                            Text(Format.percent(goal.progress))
                                .font(Theme.Typography.metricSmall)
                                .foregroundStyle(Theme.Colors.textSecondary)
                        }
                        if !goal.motivation.isEmpty {
                            Text("“\(goal.motivation)”")
                                .font(Theme.Typography.callout)
                                .foregroundStyle(Theme.Colors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        ProgressBar(progress: goal.progress, token: goal.colorToken)
                    }
                }
            }
        }
    }

    private var deadlineSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Due this week")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.s) {
                    ForEach(upcoming.prefix(6)) { task in
                        HStack {
                            Text(task.title)
                                .font(Theme.Typography.callout)
                                .lineLimit(1)
                            Spacer(minLength: Theme.Spacing.s)
                            if let due = task.dueDate {
                                Text(Format.relativeDay(due))
                                    .font(Theme.Typography.caption)
                                    .foregroundStyle(Theme.Colors.textSecondary)
                            }
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }

    private var stalledSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Gone quiet", subtitle: "Worth a decision either way")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.s) {
                    ForEach(stalled.prefix(4)) { project in
                        HStack {
                            Text(project.name)
                                .font(Theme.Typography.callout)
                            Spacer(minLength: Theme.Spacing.s)
                            MomentumIndicator(state: project.momentumState)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }

    private var intentionSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "An intention for the week")
            TextField("Optional", text: $intention, axis: .vertical)
                .font(Theme.Typography.body)
                .lineLimit(2...4)
                .padding(Theme.Spacing.m)
                .background(Theme.Colors.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
        }
    }

    private func load() {
        let planning = PlanningService(context: context)
        let created = planning.weeklyPlan(for: Date(), createIfMissing: true)
        plan = created
        intention = created?.intention ?? ""

        let existing = created?.entries(of: .outcome).map(\.title) ?? []
        for (index, title) in existing.prefix(3).enumerated() { outcomes[index] = title }
        focusProjects = Set((created?.entries(of: .projectFocus) ?? []).compactMap { $0.project?.id })

        let math = DayMath()
        lastWeek = planning.snapshot(forWeekContaining: math.previousWeek(before: Date()).lowerBound)

        let week = math.week(containing: Date())
        upcoming = allTasks
            .filter { $0.status.isOpen && ($0.dueDate.map { week.contains($0) } ?? false) }
            .sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }

        stalled = ProgressService(context: context).stalledProjects()

        let profile = AppBootstrap(context: context).ensureProfile()
        capacity = planning.weeklyCapacity(
            for: Date(),
            plannedDurations: allTasks
                .filter { $0.status.isOpen && $0.signalBand >= .signal }
                .map(\.effectiveDuration),
            externalBusy: calendarService.busyBlocks(in: week),
            workingHours: profile.workingDayStartHour...profile.workingDayEndHour
        )
    }

    private func save() {
        guard let plan else { return dismiss() }
        let planning = PlanningService(context: context)

        plan.intention = intention
        plan.entries.removeAll()

        for (index, outcome) in outcomes.enumerated() {
            let trimmed = outcome.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { continue }
            let entry = WeeklyPlanEntry(title: trimmed, kind: .outcome, sortOrder: index)
            entry.plan = plan
            plan.entries.append(entry)
        }

        for (index, id) in focusProjects.enumerated() {
            guard let project = projects.first(where: { $0.id == id }) else { continue }
            let entry = WeeklyPlanEntry(title: project.name, kind: .projectFocus, sortOrder: index)
            entry.project = project
            entry.plan = plan
            plan.entries.append(entry)
        }

        let award = planning.completeWeeklyPlan(plan)
        try? context.save()

        model.celebrate(Celebration(
            title: "Week planned",
            message: "That's the hard part done.",
            experience: award.amount
        ))
        Haptics.light()
        dismiss()
    }
}
