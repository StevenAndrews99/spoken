import SwiftUI
import SwiftData
import SpokenKit

/// One task, in full.
///
/// Progressive disclosure throughout: the essentials are always visible, and
/// the advanced sections are collapsed until asked for. A task with a title and
/// nothing else should not look like a form the user failed to complete.
struct TaskDetailView: View {
    @Bindable var task: TaskItem

    @Environment(\.modelContext) private var context
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    @State private var isShowingEditor = false
    @State private var isShowingFocus = false
    @State private var isShowingSignalDetail = false
    @State private var newSubtask = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                headerCard
                if task.isBlocked { blockedCard }
                if !task.subtasks.isEmpty || task.status.isOpen { subtaskSection }
                contextSection
                if !task.detail.isEmpty || !task.notes.isEmpty { notesSection }
                actionSection
            }
            .padding(Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xxxl)
        }
        .background(Theme.Colors.background)
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Edit") { isShowingEditor = true }
            }
        }
        .sheet(isPresented: $isShowingEditor) {
            TaskEditorView(task: task)
        }
        .fullScreenCover(isPresented: $isShowingFocus) {
            FocusSessionView(task: task)
        }
        .sheet(isPresented: $isShowingSignalDetail) {
            SignalExplanationView(task: task)
        }
    }

    // MARK: - Sections

    private var headerCard: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                HStack(alignment: .top) {
                    Text(task.title)
                        .font(Theme.Typography.title)
                        .foregroundStyle(Theme.Colors.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: Theme.Spacing.m)
                    Button {
                        isShowingSignalDetail = true
                    } label: {
                        SignalBadge(
                            band: task.signalBand,
                            score: task.signalScore,
                            isOverridden: task.manualSignalBand != nil,
                            style: .full
                        )
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Explains why this scored the way it did")
                }

                if !task.detail.isEmpty {
                    Text(task.detail)
                        .font(Theme.Typography.body)
                        .foregroundStyle(Theme.Colors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                HStack(spacing: Theme.Spacing.s) {
                    if let due = task.dueDate {
                        Label(Format.relativeDay(due), systemImage: "calendar")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(task.isOverdue ? PaletteToken.peach.color : Theme.Colors.textSecondary)
                    }
                    if let estimate = task.estimatedDuration {
                        Label(Format.duration(estimate), systemImage: "clock")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                    }
                    Spacer(minLength: 0)
                }

                Button(task.isComplete ? "Mark not done" : "Mark done") {
                    toggle()
                }
                .buttonStyle(SoftButtonStyle(token: task.signalBand.color, isProminent: !task.isComplete))
            }
        }
    }

    private var blockedCard: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                Label("Waiting on other work", systemImage: "lock")
                    .font(Theme.Typography.cardTitle)
                    .foregroundStyle(Theme.Colors.textPrimary)
                Text("This can't start until these are done.")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
                ForEach(task.openBlockers) { blocker in
                    NavigationLink(value: blocker) {
                        HStack {
                            Image(systemName: "circle")
                                .font(.caption)
                                .foregroundStyle(Theme.Colors.textTertiary)
                            Text(blocker.title)
                                .font(Theme.Typography.callout)
                                .foregroundStyle(Theme.Colors.textPrimary)
                            Spacer(minLength: 0)
                        }
                        .frame(minHeight: 36)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private var subtaskSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "Steps",
                subtitle: task.subtasks.isEmpty ? nil : "\(task.subtasks.filter(\.isComplete).count) of \(task.subtasks.count)"
            )
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: Theme.Spacing.s) {
                    ForEach(task.subtasks.sorted { $0.sortOrder < $1.sortOrder }) { subtask in
                        HStack(spacing: Theme.Spacing.m) {
                            Button {
                                subtask.isComplete.toggle()
                                subtask.completedAt = subtask.isComplete ? Date() : nil
                                Haptics.light()
                            } label: {
                                Image(systemName: subtask.isComplete ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(subtask.isComplete ? Theme.Colors.positive : Theme.Colors.textTertiary)
                                    .frame(width: 44, height: 44)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .frame(width: 24)
                            Text(subtask.title)
                                .font(Theme.Typography.callout)
                                .foregroundStyle(subtask.isComplete ? Theme.Colors.textTertiary : Theme.Colors.textPrimary)
                                .strikethrough(subtask.isComplete)
                            Spacer(minLength: 0)
                        }
                    }

                    HStack {
                        Image(systemName: "plus.circle")
                            .foregroundStyle(Theme.Colors.textTertiary)
                        TextField("Add a step", text: $newSubtask)
                            .font(Theme.Typography.callout)
                            .onSubmit(addSubtask)
                    }
                    .frame(minHeight: 44)
                }
            }
        }
    }

    private var contextSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "What this connects to")
            Card {
                VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                    if let project = task.project {
                        NavigationLink {
                            ProjectDashboardView(project: project)
                        } label: {
                            LinkRow(symbolName: project.symbolName, title: project.name, subtitle: "Project", token: project.colorToken)
                        }
                        .buttonStyle(.plain)
                    }
                    if let goal = task.goal {
                        NavigationLink {
                            GoalDetailView(goal: goal)
                        } label: {
                            LinkRow(symbolName: "target", title: goal.title, subtitle: "Goal · \(Format.percent(goal.progress)) there", token: goal.colorToken)
                        }
                        .buttonStyle(.plain)
                    }
                    if !task.roles.isEmpty || !task.areas.isEmpty {
                        FlowChips(
                            chips: task.roles.map { ($0.name, $0.symbolName, $0.colorToken) }
                                + task.areas.map { ($0.name, $0.symbolName, $0.colorToken) }
                        )
                    }
                    if task.project == nil && task.goal == nil && task.roles.isEmpty && task.areas.isEmpty {
                        Text("Not linked to anything yet. That's fine — but linking it is what lets the app show the difference it makes.")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    private var notesSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Notes")
            Card {
                Text(task.notes.isEmpty ? task.detail : task.notes)
                    .font(Theme.Typography.body)
                    .foregroundStyle(Theme.Colors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var actionSection: some View {
        VStack(spacing: Theme.Spacing.m) {
            if task.status.isOpen {
                Button {
                    isShowingFocus = true
                } label: {
                    Label("Start a focus session", systemImage: "scope")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(SoftButtonStyle(token: .blue, isProminent: true))

                Button {
                    let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Date())
                    TaskService(context: context).postpone(task, to: tomorrow)
                    Haptics.light()
                } label: {
                    Label("Push to tomorrow", systemImage: "arrow.turn.up.right")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(SoftButtonStyle(token: .slate))

                if !task.isSomeday {
                    Button {
                        TaskService(context: context).moveToSomeday(task)
                        Haptics.light()
                    } label: {
                        Label("Move to Someday", systemImage: "moon.stars")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(SoftButtonStyle(token: .lavender))
                }
            }
        }
    }

    // MARK: - Actions

    private func toggle() {
        let service = TaskService(context: context)
        if task.isComplete {
            service.reopen(task)
        } else {
            let outcome = service.complete(task)
            Haptics.taskCompleted(isMeaningful: outcome.band.isMeaningful)
            if let celebration = Celebration.taskCompleted(outcome, title: task.title) {
                model.celebrate(celebration)
            }
        }
    }

    private func addSubtask() {
        let trimmed = newSubtask.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let subtask = Subtask(title: trimmed, sortOrder: task.subtasks.count)
        subtask.task = task
        task.subtasks.append(subtask)
        newSubtask = ""
        Haptics.light()
    }
}

struct LinkRow: View {
    let symbolName: String
    let title: String
    let subtitle: String
    var token: PaletteToken = .blue

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            Image(systemName: symbolName)
                .foregroundStyle(token.color)
                .frame(width: 24)
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .font(Theme.Typography.callout)
                    .foregroundStyle(Theme.Colors.textPrimary)
                Text(subtitle)
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.right")
                .font(.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// A scrolling row of chips. A wrapping layout is tempting here, but chips are
/// user-named and can be long; scrolling degrades predictably where wrapping
/// starts truncating.
struct FlowChips: View {
    let chips: [(String, String, PaletteToken)]

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Spacing.s) {
                ForEach(Array(chips.enumerated()), id: \.offset) { _, chip in
                    Chip(title: chip.0, symbolName: chip.1, token: chip.2)
                }
            }
        }
    }
}

/// Shows the engine's working. A score nobody can interrogate is a score nobody
/// will trust.
struct SignalExplanationView: View {
    let task: TaskItem

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @State private var override: SignalBand?

    private var result: SignalScore {
        SignalService().score(task)
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                        SignalBadge(band: result.band, score: result.score, isOverridden: result.isOverridden, style: .full)
                        Text(result.explanation)
                            .font(Theme.Typography.body)
                            .foregroundStyle(Theme.Colors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.vertical, Theme.Spacing.xs)
                }

                Section("What went into it") {
                    ForEach(result.contributions.sorted { $0.contribution > $1.contribution }) { contribution in
                        HStack {
                            Text(contribution.factor.title)
                                .font(Theme.Typography.callout)
                            Spacer(minLength: Theme.Spacing.m)
                            ProgressBar(progress: contribution.value, token: .blue)
                                .frame(width: 80)
                            Text("+\(Format.metric(contribution.contribution))")
                                .font(Theme.Typography.caption)
                                .monospacedDigit()
                                .foregroundStyle(Theme.Colors.textTertiary)
                                .frame(width: 44, alignment: .trailing)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }

                Section {
                    Picker("Set it yourself", selection: $override) {
                        Text("Let the app decide").tag(SignalBand?.none)
                        ForEach([SignalBand.critical, .high, .signal, .low, .noise], id: \.self) { band in
                            Text(band.title).tag(SignalBand?.some(band))
                        }
                    }
                } footer: {
                    Text("Your call always wins over the calculation.")
                }
            }
            .navigationTitle("Why this score")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        task.manualSignalBand = override
                        SignalService().refresh(task)
                        dismiss()
                    }
                }
            }
            .onAppear { override = task.manualSignalBand }
        }
    }
}
