import SwiftUI
import SwiftData
import SpokenKit

/// The project dashboard.
///
/// Built to answer, in order: what are we trying to do, what happens next, how
/// far along are we, what is stuck, and what will it cost. Sections appear only
/// when they have something in them, so a young project stays readable.
struct ProjectDashboardView: View {
    @Bindable var project: Project

    @Environment(\.modelContext) private var context
    @Environment(AppModel.self) private var model

    @State private var isShowingEditor = false
    @State private var momentum: MomentumResult?
    @State private var financials: FinancialSummary = FinancialSummary()

    private var openTasks: [TaskItem] {
        project.tasks
            .filter { $0.status.isOpen }
            .sorted { $0.signalScore > $1.signalScore }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                header
                momentumSection
                if !project.goals.isEmpty { goalsSection }
                if !project.kpis.isEmpty { kpiSection }
                nextUpSection
                if !project.milestones.isEmpty { milestoneSection }
                if financials.totalPotential > 0 || !project.recurringCosts.isEmpty { costSection }
                if !project.resources.isEmpty { resourceSection }
                activitySection
            }
            .padding(Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xxxl)
        }
        .background(Theme.Colors.background)
        .navigationTitle(project.name)
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: TaskItem.self) { TaskDetailView(task: $0) }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Edit") { isShowingEditor = true }
            }
        }
        .sheet(isPresented: $isShowingEditor) { ProjectEditorView(project: project) }
        .task { refresh() }
    }

    private func refresh() {
        momentum = MomentumService(context: context).refresh(project)
        financials = PurchaseService(context: context).summary(for: project)
    }

    // MARK: - Sections

    private var header: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                HStack(spacing: Theme.Spacing.m) {
                    Image(systemName: project.symbolName)
                        .font(.title2)
                        .foregroundStyle(project.colorToken.color)
                        .frame(width: 44, height: 44)
                        .background(project.colorToken.soft, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(project.name)
                            .font(Theme.Typography.title)
                            .foregroundStyle(Theme.Colors.textPrimary)
                        Text(project.status.title)
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                    }
                    Spacer(minLength: 0)
                }

                if !project.detail.isEmpty {
                    Text(project.detail)
                        .font(Theme.Typography.body)
                        .foregroundStyle(Theme.Colors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                HStack(spacing: Theme.Spacing.m) {
                    ProgressBar(progress: project.taskProgress, token: project.colorToken)
                    Text(Format.percent(project.taskProgress))
                        .font(Theme.Typography.caption)
                        .monospacedDigit()
                        .foregroundStyle(Theme.Colors.textSecondary)
                }

                if let target = project.targetDate {
                    Label("Target \(Format.relativeDay(target))", systemImage: "flag")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
            }
        }
    }

    private var momentumSection: some View {
        Card {
            HStack(spacing: Theme.Spacing.l) {
                ProgressRing(
                    progress: (momentum?.score ?? project.momentumScore) / 100,
                    size: 60,
                    token: project.momentumState.color,
                    label: "\(Int(momentum?.score ?? project.momentumScore))"
                )
                VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                    MomentumIndicator(
                        state: momentum?.state ?? project.momentumState,
                        score: momentum?.score,
                        trend: momentum?.trend
                    )
                    Text((momentum?.state ?? project.momentumState).summary)
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textSecondary)
                    if let trend = momentum?.trend, abs(trend) >= 1 {
                        Text(trend > 0 ? "Up \(Int(trend)) on the fortnight before" : "Down \(Int(abs(trend))) on the fortnight before")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textTertiary)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }

    private var goalsSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "What this is for")
            ForEach(project.goals) { goal in
                NavigationLink { GoalDetailView(goal: goal) } label: {
                    GoalCard(goal: goal)
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var kpiSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Numbers")
            ForEach(project.kpis.sorted { $0.sortOrder < $1.sortOrder }) { kpi in
                KPIWidget(kpi: kpi)
            }
        }
    }

    private var nextUpSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "Next up",
                subtitle: openTasks.isEmpty ? nil : "\(openTasks.count) open"
            )
            if openTasks.isEmpty {
                Card {
                    EmptyStateView(
                        symbolName: "checkmark.circle",
                        title: "No tasks yet",
                        message: "What's the next action that would move this forward?",
                        actionTitle: "Add one",
                        action: { model.isShowingQuickCapture = true }
                    )
                }
            } else {
                Card(padding: Theme.Spacing.m) {
                    VStack(spacing: 0) {
                        ForEach(openTasks.prefix(6)) { task in
                            NavigationLink(value: task) {
                                TaskRow(task: task, showsProject: false, onToggle: { complete(task) })
                            }
                            .buttonStyle(.plain)
                            if task.id != openTasks.prefix(6).last?.id {
                                Divider().overlay(Theme.Colors.separator)
                            }
                        }
                    }
                }
                NavigationLink {
                    TaskListView(initialFilter: .all, project: project, titleOverride: project.name)
                } label: {
                    Text("See all \(project.tasks.count) tasks")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.accent)
                }
            }
        }
    }

    private var milestoneSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Milestones")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.m) {
                    ForEach(project.milestones.sorted { ($0.targetDate ?? .distantFuture) < ($1.targetDate ?? .distantFuture) }) { milestone in
                        HStack(spacing: Theme.Spacing.m) {
                            Image(systemName: milestone.isComplete ? "flag.fill" : "flag")
                                .foregroundStyle(milestone.isComplete ? Theme.Colors.positive : Theme.Colors.textTertiary)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(milestone.title)
                                    .font(Theme.Typography.callout)
                                    .foregroundStyle(Theme.Colors.textPrimary)
                                if let target = milestone.targetDate {
                                    Text(Format.relativeDay(target))
                                        .font(Theme.Typography.caption)
                                        .foregroundStyle(milestone.isOverdue ? PaletteToken.peach.color : Theme.Colors.textSecondary)
                                }
                            }
                            Spacer(minLength: 0)
                        }
                        .frame(minHeight: 40)
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }

    private var costSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "What this costs",
                subtitle: "If you buy everything currently on the list"
            )
            NavigationLink {
                ProjectPurchasesView(project: project)
            } label: {
                Card {
                    VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                        HStack {
                            Text(Format.moneyRounded(financials.totalPotential))
                                .font(Theme.Typography.metric)
                                .foregroundStyle(Theme.Colors.textPrimary)
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.right")
                                .font(.caption)
                                .foregroundStyle(Theme.Colors.textTertiary)
                        }
                        HStack(spacing: Theme.Spacing.l) {
                            costFigure("Committed", financials.committed)
                            costFigure("Planned", financials.planned)
                            costFigure("Considering", financials.considering)
                        }
                        if financials.monthlyRecurring > 0 {
                            Text("Plus \(Format.money(financials.monthlyRecurring)) a month in subscriptions")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                        }
                    }
                }
            }
            .buttonStyle(.plain)
        }
    }

    private func costFigure(_ label: String, _ amount: Decimal) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(Format.moneyRounded(amount))
                .font(Theme.Typography.metricSmall)
                .foregroundStyle(Theme.Colors.textPrimary)
            Text(label)
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
        }
        .accessibilityElement(children: .combine)
    }

    private var resourceSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Resources")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.s) {
                    ForEach(project.resources) { resource in
                        if let url = resource.url {
                            Link(destination: url) {
                                LinkRow(
                                    symbolName: "link",
                                    title: resource.title,
                                    subtitle: resource.displayHost ?? "",
                                    token: project.colorToken
                                )
                            }
                        } else {
                            LinkRow(symbolName: "doc", title: resource.title, subtitle: resource.detail, token: project.colorToken)
                        }
                    }
                }
            }
        }
    }

    private var activitySection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Recently")
            ProjectActivityList(projectID: project.id)
        }
    }

    private func complete(_ task: TaskItem) {
        let outcome = TaskService(context: context).complete(task)
        Haptics.taskCompleted(isMeaningful: outcome.band.isMeaningful)
        if let celebration = Celebration.taskCompleted(outcome, title: task.title) {
            model.celebrate(celebration)
        }
        refresh()
    }
}

struct ProjectActivityList: View {
    let projectID: UUID

    @Environment(\.modelContext) private var context
    @State private var records: [ActivityRecord] = []

    var body: some View {
        Card(padding: Theme.Spacing.m) {
            if records.isEmpty {
                Text("Nothing logged here yet.")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
            } else {
                VStack(spacing: Theme.Spacing.s) {
                    ForEach(records.prefix(8)) { record in
                        HStack(spacing: Theme.Spacing.m) {
                            Circle()
                                .fill(record.signalBand.color.color)
                                .frame(width: 6, height: 6)
                            Text(record.title)
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textPrimary)
                                .lineLimit(1)
                            Spacer(minLength: Theme.Spacing.s)
                            Text(Format.relativeDay(record.occurredAt))
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textTertiary)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
        .task {
            let cutoff = Date().addingTimeInterval(-30 * 86_400)
            records = ActivityLog(context: context).records(forProject: projectID, since: cutoff)
        }
    }
}

/// A single tracked number, with its trend.
struct KPIWidget: View {
    let kpi: KPI

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                HStack {
                    Text(kpi.name)
                        .font(Theme.Typography.cardTitle)
                        .foregroundStyle(Theme.Colors.textPrimary)
                    Spacer(minLength: Theme.Spacing.s)
                    if let change = kpi.latestChange, change != 0 {
                        Label(
                            Format.signed(change),
                            systemImage: change > 0 ? "arrow.up.right" : "arrow.down.right"
                        )
                        .font(Theme.Typography.caption)
                        .foregroundStyle(
                            (kpi.isMovingWell ?? false) ? Theme.Colors.positive : Theme.Colors.textTertiary
                        )
                    }
                }

                HStack(alignment: .firstTextBaseline, spacing: Theme.Spacing.xs) {
                    Text(Format.metric(kpi.currentValue))
                        .font(Theme.Typography.metric)
                        .foregroundStyle(Theme.Colors.textPrimary)
                    Text("of \(Format.metric(kpi.targetValue, unit: kpi.unit))")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }

                ProgressBar(progress: kpi.progress, token: kpi.progress >= 1 ? .sage : .blue)

                if kpi.measurements.count >= 2 {
                    KPISparkline(values: kpi.sortedMeasurements.map(\.value), direction: kpi.direction)
                        .frame(height: 32)
                }
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(kpi.name), \(Format.metric(kpi.currentValue, unit: kpi.unit)) of \(Format.metric(kpi.targetValue))")
    }
}

/// A minimal trend line. No axes, no gridlines — it exists to show shape.
struct KPISparkline: View {
    let values: [Double]
    var direction: MetricDirection = .increase

    var body: some View {
        GeometryReader { proxy in
            let points = normalisedPoints(in: proxy.size)
            Path { path in
                guard let first = points.first else { return }
                path.move(to: first)
                for point in points.dropFirst() { path.addLine(to: point) }
            }
            .stroke(Theme.Colors.accent, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        }
        .accessibilityHidden(true)
    }

    private func normalisedPoints(in size: CGSize) -> [CGPoint] {
        guard values.count >= 2 else { return [] }
        let minimum = values.min() ?? 0
        let maximum = values.max() ?? 1
        let span = maximum - minimum
        let step = size.width / CGFloat(values.count - 1)

        return values.enumerated().map { index, value in
            // A flat series draws through the middle rather than collapsing to
            // the baseline, which would read as a crash.
            let ratio = span == 0 ? 0.5 : (value - minimum) / span
            return CGPoint(x: CGFloat(index) * step, y: size.height * (1 - ratio))
        }
    }
}
