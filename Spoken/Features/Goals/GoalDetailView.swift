import SwiftUI
import SwiftData
import SpokenKit

/// One goal, with its reason kept in view.
struct GoalDetailView: View {
    @Bindable var goal: Goal

    @Environment(\.modelContext) private var context
    @State private var isShowingEditor = false
    @State private var recordingKPI: KPI?

    private var openTasks: [TaskItem] {
        goal.tasks.filter { $0.status.isOpen }.sorted { $0.signalScore > $1.signalScore }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                header
                if !goal.motivation.isEmpty { motivationCard }
                if !goal.kpis.isEmpty { kpiSection }
                if !goal.milestones.isEmpty { milestoneSection }
                if !openTasks.isEmpty { taskSection }
                if !goal.projects.isEmpty { projectSection }
            }
            .padding(Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xxxl)
        }
        .background(Theme.Colors.background)
        .navigationTitle("Goal")
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: TaskItem.self) { TaskDetailView(task: $0) }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Edit") { isShowingEditor = true }
            }
        }
        .sheet(isPresented: $isShowingEditor) { GoalEditorView(goal: goal) }
        .sheet(item: $recordingKPI) { kpi in
            RecordMeasurementView(kpi: kpi)
        }
    }

    private var header: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                Text(goal.title)
                    .font(Theme.Typography.title)
                    .foregroundStyle(Theme.Colors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)

                if !goal.detail.isEmpty {
                    Text(goal.detail)
                        .font(Theme.Typography.body)
                        .foregroundStyle(Theme.Colors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                HStack(spacing: Theme.Spacing.l) {
                    ProgressRing(
                        progress: goal.progress,
                        size: 64,
                        token: goal.colorToken,
                        label: Format.percent(goal.progress)
                    )
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        if let value = goal.targetValue {
                            Text("\(Format.metric(goal.currentValue ?? 0)) of \(Format.metric(value, unit: goal.unit))")
                                .font(Theme.Typography.metricSmall)
                                .foregroundStyle(Theme.Colors.textPrimary)
                        }
                        if let target = goal.targetDate {
                            Label("By \(Format.relativeDay(target))", systemImage: "flag")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                        }
                        Chip(title: goal.status.title, token: goal.colorToken)
                    }
                    Spacer(minLength: 0)
                }
            }
        }
    }

    /// The "why", given real estate. It is the part that keeps a goal alive
    /// when the tasks underneath it get boring.
    private var motivationCard: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                Label("Why this matters", systemImage: "quote.opening")
                    .font(Theme.Typography.sectionHeader)
                    .foregroundStyle(Theme.Colors.textSecondary)
                Text(goal.motivation)
                    .font(Theme.Typography.body)
                    .foregroundStyle(Theme.Colors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var kpiSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Numbers")
            ForEach(goal.kpis.sorted { $0.sortOrder < $1.sortOrder }) { kpi in
                Button { recordingKPI = kpi } label: { KPIWidget(kpi: kpi) }
                    .buttonStyle(.plain)
            }
        }
    }

    private var milestoneSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Milestones")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.s) {
                    ForEach(goal.milestones.sorted { ($0.targetDate ?? .distantFuture) < ($1.targetDate ?? .distantFuture) }) { milestone in
                        HStack {
                            Image(systemName: milestone.isComplete ? "flag.fill" : "flag")
                                .foregroundStyle(milestone.isComplete ? Theme.Colors.positive : Theme.Colors.textTertiary)
                            Text(milestone.title)
                                .font(Theme.Typography.callout)
                            Spacer(minLength: 0)
                            if let target = milestone.targetDate {
                                Text(Format.relativeDay(target))
                                    .font(Theme.Typography.caption)
                                    .foregroundStyle(Theme.Colors.textSecondary)
                            }
                        }
                        .frame(minHeight: 36)
                    }
                }
            }
        }
    }

    private var taskSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Work toward it")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: 0) {
                    ForEach(openTasks.prefix(6)) { task in
                        NavigationLink(value: task) {
                            TaskRow(task: task, onToggle: {
                                _ = TaskService(context: context).complete(task)
                                Haptics.taskCompleted(isMeaningful: task.signalBand.isMeaningful)
                            })
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }

    private var projectSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Projects")
            ForEach(goal.projects) { project in
                NavigationLink { ProjectDashboardView(project: project) } label: {
                    ProjectSummaryCard(project: project)
                }
                .buttonStyle(.plain)
            }
        }
    }
}

/// Records a new value for a tracked number.
struct RecordMeasurementView: View {
    let kpi: KPI

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var value: Double = 0
    @State private var note = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        Text(kpi.name)
                        Spacer()
                        TextField("Value", value: $value, format: .number)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                            .frame(width: 110)
                    }
                    TextField("Note", text: $note, axis: .vertical)
                        .lineLimit(1...3)
                } footer: {
                    Text("Currently \(Format.metric(kpi.currentValue, unit: kpi.unit)), target \(Format.metric(kpi.targetValue, unit: kpi.unit)).")
                }
            }
            .navigationTitle("Update")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save).fontWeight(.semibold)
                }
            }
            .onAppear { value = kpi.currentValue }
        }
    }

    private func save() {
        let previousProgress = kpi.progress

        let measurement = KPIMeasurement(value: value, note: note)
        measurement.kpi = kpi
        kpi.measurements.append(measurement)
        context.insert(measurement)

        // How much of the remaining gap this closed, so momentum can weigh it
        // against other kinds of progress.
        let delta = kpi.progress - previousProgress

        ActivityLog(context: context).record(
            .kpiRecorded,
            title: kpi.name,
            progressDelta: max(0, delta),
            project: kpi.project,
            goal: kpi.goal,
            kpi: kpi
        )

        if let project = kpi.project {
            MomentumService(context: context).refresh(project)
        }
        Haptics.light()
        dismiss()
    }
}
