import SwiftUI
import SwiftData
import SpokenKit

/// The home screen. Answers one question: what deserves my attention today?
///
/// Everything below the fold is progressive disclosure. The screen opens on
/// three to five things and a sense of how the day is shaped, not on a wall of
/// widgets.
struct TodayView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.modelContext) private var context
    @Environment(CalendarService.self) private var calendarService

    @State private var viewModel = TodayViewModel()
    @State private var focusTask: TaskItem?

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                    header
                    todaysSignalSection
                    if !viewModel.overdue.isEmpty { overdueSection }
                    if !viewModel.scheduledBlocks.isEmpty { scheduleSection }
                    if viewModel.inboxCount > 0 || viewModel.lowSignalCount > 0 { attentionSection }
                    if !viewModel.activeProjects.isEmpty { projectsSection }
                    wheelSection
                    if !viewModel.upcomingDeadlines.isEmpty { upcomingSection }
                }
                .padding(Theme.Spacing.l)
                .padding(.bottom, Theme.Spacing.xxxl * 2)
            }
            .background(Theme.Colors.background)
            .navigationDestination(for: TaskItem.self) { TaskDetailView(task: $0) }
            .navigationTitle("Today")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        model.isShowingSearch = true
                    } label: {
                        Image(systemName: "magnifyingglass")
                    }
                    .accessibilityLabel("Search")
                }
            }
            .refreshable { viewModel.refresh() }
            .task {
                viewModel.configure(context: context, calendar: calendarService)
                viewModel.refresh()
            }
            .fullScreenCover(item: $focusTask) { task in
                FocusSessionView(task: task)
            }
        }
    }

    // MARK: - Header

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            Text(viewModel.greeting)
                .font(Theme.Typography.largeTitle)
                .foregroundStyle(Theme.Colors.textPrimary)
            Text(Format.longDate(Date()))
                .font(Theme.Typography.callout)
                .foregroundStyle(Theme.Colors.textSecondary)

            if let message = viewModel.mascotMessage {
                MascotMessageView(message: message, expression: mascotExpression)
                    .padding(.top, Theme.Spacing.xs)
            }
        }
    }

    private var mascotExpression: MascotView.Expression {
        if viewModel.capacity?.isOvercommitted == true { return .concerned }
        if viewModel.overdue.count >= 3 { return .thinking }
        if viewModel.streak >= 5 { return .pleased }
        return .calm
    }

    // MARK: - Today's Signal

    private var todaysSignalSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "Today's Signal",
                subtitle: signalSubtitle
            )

            if viewModel.picks.isEmpty {
                Card {
                    EmptyStateView(
                        symbolName: "waveform",
                        title: "Nothing pressing",
                        message: "No high-signal work is waiting. That's a fine place to be — or add something you've been meaning to move forward.",
                        actionTitle: "Capture something",
                        action: { model.isShowingQuickCapture = true },
                        showsMascot: true
                    )
                }
            } else {
                VStack(spacing: Theme.Spacing.m) {
                    ForEach(viewModel.picks) { task in
                        SignalTaskCard(
                            task: task,
                            onComplete: { complete(task) },
                            onFocus: { focusTask = task },
                            onDefer: { postpone(task) }
                        )
                    }
                }

                if let capacity = viewModel.capacity, capacity.isOvercommitted {
                    CapacityNotice(report: capacity)
                }
            }
        }
    }

    private var signalSubtitle: String? {
        guard !viewModel.picks.isEmpty else { return nil }
        let total = Format.duration(viewModel.signal.totalEstimatedDuration)
        let done = viewModel.picks.filter(\.isComplete).count
        if done > 0 { return "\(done) of \(viewModel.picks.count) done · \(total) planned" }
        return "\(viewModel.picks.count) things · about \(total)"
    }

    // MARK: - Sections

    private var overdueSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "Past their date",
                subtitle: "\(viewModel.overdue.count) waiting on a decision"
            )
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: 0) {
                    ForEach(viewModel.overdue.prefix(4)) { task in
                        NavigationLink(value: task) {
                            TaskRow(task: task, onToggle: { complete(task) })
                        }
                        .buttonStyle(.plain)
                        if task.id != viewModel.overdue.prefix(4).last?.id {
                            Divider().overlay(Theme.Colors.separator)
                        }
                    }
                }
            }
        }
    }

    private var scheduleSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "On the calendar")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.m) {
                    ForEach(viewModel.scheduledBlocks) { block in
                        TimeBlockRow(block: block)
                    }
                }
            }
        }
    }

    private var attentionSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            HStack(spacing: Theme.Spacing.m) {
                if viewModel.inboxCount > 0 {
                    NavigationLink {
                        InboxView()
                    } label: {
                        MiniStatCard(
                            symbolName: "tray",
                            value: "\(viewModel.inboxCount)",
                            label: "in your inbox",
                            token: .lavender
                        )
                    }
                    .buttonStyle(.plain)
                }
                if viewModel.lowSignalCount > 0 {
                    NavigationLink {
                        NoiseFilterView()
                    } label: {
                        MiniStatCard(
                            symbolName: "waveform.slash",
                            value: "\(viewModel.lowSignalCount)",
                            label: "quieter items",
                            token: .slate
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private var projectsSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Projects")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: Theme.Spacing.m) {
                    ForEach(viewModel.activeProjects.prefix(6)) { project in
                        NavigationLink {
                            ProjectDashboardView(project: project)
                        } label: {
                            ProjectMomentumCard(project: project)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 1)
            }
        }
    }

    private var wheelSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "Your week so far",
                actionTitle: "Details",
                action: { model.selectedTab = .progress }
            )
            Card {
                HStack(spacing: Theme.Spacing.l) {
                    WheelChart(wheel: viewModel.wheel, size: 120, colors: viewModel.spokeColors)
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        if viewModel.wheel.hasData {
                            Text("\(Int(viewModel.wheel.alignmentScore))%")
                                .font(Theme.Typography.metric)
                                .foregroundStyle(Theme.Colors.textPrimary)
                            Text("of your week matched what you intended")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                            if let neglected = viewModel.wheel.mostNeglected {
                                Text("\(neglected.name) has had the least")
                                    .font(Theme.Typography.caption)
                                    .foregroundStyle(Theme.Colors.textTertiary)
                                    .padding(.top, Theme.Spacing.xxs)
                            }
                        } else {
                            Text("Nothing tracked yet this week.")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                        }
                    }
                    Spacer(minLength: 0)
                }
            }
        }
    }

    private var upcomingSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Coming up")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.s) {
                    ForEach(viewModel.upcomingDeadlines) { task in
                        HStack {
                            Text(task.title)
                                .font(Theme.Typography.callout)
                                .foregroundStyle(Theme.Colors.textPrimary)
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

    // MARK: - Actions

    private func complete(_ task: TaskItem) {
        let service = TaskService(context: context)
        let wasComplete = task.isComplete
        if wasComplete {
            service.reopen(task)
        } else {
            let outcome = service.complete(task)
            Haptics.taskCompleted(isMeaningful: outcome.band.isMeaningful)
            if let celebration = Celebration.taskCompleted(outcome, title: task.title) {
                model.celebrate(celebration)
            }
        }
        viewModel.refresh()
    }

    private func postpone(_ task: TaskItem) {
        let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Date())
        TaskService(context: context).postpone(task, to: tomorrow)
        Haptics.light()
        viewModel.refresh()
    }
}

// MARK: - Supporting views

/// A task on the Today list, with the context that makes it worth doing.
struct SignalTaskCard: View {
    let task: TaskItem
    let onComplete: () -> Void
    let onFocus: () -> Void
    let onDefer: () -> Void

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                HStack(alignment: .top, spacing: Theme.Spacing.m) {
                    Button(action: onComplete) {
                        Image(systemName: task.isComplete ? "checkmark.circle.fill" : "circle")
                            .font(.title2)
                            .foregroundStyle(task.isComplete ? task.signalBand.color.color : Theme.Colors.textTertiary)
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .offset(x: -Theme.Spacing.s, y: -Theme.Spacing.s)
                    .frame(width: 28, height: 28, alignment: .topLeading)
                    .accessibilityLabel(task.isComplete ? "Mark not done" : "Mark done")

                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        Text(task.title)
                            .font(Theme.Typography.cardTitle)
                            .foregroundStyle(task.isComplete ? Theme.Colors.textTertiary : Theme.Colors.textPrimary)
                            .strikethrough(task.isComplete)
                            .fixedSize(horizontal: false, vertical: true)

                        if let goal = task.goal {
                            Label(goal.title, systemImage: "target")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                                .lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                    SignalBadge(band: task.signalBand, score: task.signalScore, isOverridden: task.manualSignalBand != nil)
                }

                HStack(spacing: Theme.Spacing.s) {
                    if let project = task.project {
                        Chip(title: project.name, symbolName: project.symbolName, token: project.colorToken)
                    }
                    ForEach(task.roles.prefix(1)) { role in
                        Chip(title: role.name, symbolName: role.symbolName, token: role.colorToken)
                    }
                    if let estimate = task.estimatedDuration {
                        Text(Format.duration(estimate))
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textTertiary)
                    }
                    if let start = task.scheduledStart, let end = task.scheduledEnd {
                        Text(Format.timeRange(start, end))
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textTertiary)
                    }
                    Spacer(minLength: 0)
                }

                if !task.isComplete {
                    HStack(spacing: Theme.Spacing.m) {
                        Button("Focus", action: onFocus)
                            .buttonStyle(SoftButtonStyle(token: task.signalBand.color))
                        Button("Not today", action: onDefer)
                            .buttonStyle(SoftButtonStyle(token: .slate))
                        Spacer(minLength: 0)
                    }
                }
            }
        }
        .accessibilityElement(children: .contain)
    }
}

/// Says plainly when the day is fuller than the plan admits.
struct CapacityNotice: View {
    let report: CapacityReport

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            Image(systemName: "clock.badge.exclamationmark")
                .foregroundStyle(PaletteToken.peach.color)
            Text(report.summary)
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(Theme.Spacing.m)
        .background(
            PaletteToken.peach.soft,
            in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous)
        )
        .accessibilityElement(children: .combine)
    }
}

struct MiniStatCard: View {
    let symbolName: String
    let value: String
    let label: String
    var token: PaletteToken = .blue

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            Image(systemName: symbolName)
                .font(.title3)
                .foregroundStyle(token.color)
            VStack(alignment: .leading, spacing: 0) {
                Text(value)
                    .font(Theme.Typography.metricSmall)
                    .foregroundStyle(Theme.Colors.textPrimary)
                Text(label)
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(Theme.Spacing.m)
        .frame(maxWidth: .infinity)
        .background(token.soft, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(value) \(label)")
    }
}

struct ProjectMomentumCard: View {
    let project: Project

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            HStack(spacing: Theme.Spacing.s) {
                Image(systemName: project.symbolName)
                    .foregroundStyle(project.colorToken.color)
                Text(project.name)
                    .font(Theme.Typography.cardTitle)
                    .foregroundStyle(Theme.Colors.textPrimary)
                    .lineLimit(1)
            }
            MomentumIndicator(state: project.momentumState)
            ProgressBar(progress: project.taskProgress, token: project.colorToken)
            Text("\(project.openTasks.count) open")
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
        }
        .padding(Theme.Spacing.m)
        .frame(width: 180, alignment: .leading)
        .background(Theme.Colors.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous))
        .shadow(color: Theme.Shadow.color, radius: Theme.Shadow.radius, y: Theme.Shadow.y)
        .accessibilityElement(children: .combine)
    }
}

struct TimeBlockRow: View {
    let block: TimeBlock

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            RoundedRectangle(cornerRadius: 2)
                .fill(block.isIntentionalTime ? PaletteToken.mint.color : Theme.Colors.accent)
                .frame(width: 3)
            VStack(alignment: .leading, spacing: 2) {
                Text(block.title)
                    .font(Theme.Typography.callout)
                    .foregroundStyle(Theme.Colors.textPrimary)
                    .lineLimit(1)
                Text(Format.timeRange(block.startDate, block.endDate))
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
            Spacer(minLength: 0)
            Image(systemName: block.kind.symbolName)
                .font(.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
        }
        .frame(minHeight: 40)
        .accessibilityElement(children: .combine)
    }
}

#Preview {
    // One container, shared by the model and the environment. Two calls would
    // build two separate stores and the preview would render against an empty one.
    let container = SpokenContainer.previewContainer()
    return TodayView()
        .environment(AppModel(container: container, isUsingFallbackStore: false))
        .environment(CalendarService())
        .environment(NotificationService())
        .modelContainer(container)
}
