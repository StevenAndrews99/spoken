import SwiftUI
import SwiftData
import SpokenKit

/// Full task editing, with everything beyond the basics tucked behind a
/// disclosure. The first screen asks for a title and nothing else.
struct TaskEditorView: View {
    @Bindable var task: TaskItem

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @Query(sort: \Project.name) private var projects: [Project]
    @Query(sort: \Goal.title) private var goals: [Goal]
    @Query(sort: \Role.sortOrder) private var roles: [Role]
    @Query(sort: \LifeArea.sortOrder) private var areas: [LifeArea]
    @Query private var allTasks: [TaskItem]

    @State private var showsAdvanced = false
    @State private var hasEstimate = false
    @State private var estimateMinutes: Double = 30

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Title", text: $task.title, axis: .vertical)
                        .lineLimit(1...3)
                    TextField("Notes", text: $task.detail, axis: .vertical)
                        .lineLimit(1...6)
                }

                Section("Matters because") {
                    PriorityPicker(importance: Binding(
                        get: { task.importance },
                        set: { task.importance = $0; rescore() }
                    ))
                    Picker("Project", selection: Binding(
                        get: { task.project },
                        set: { task.project = $0; rescore() }
                    )) {
                        Text("None").tag(Project?.none)
                        ForEach(projects) { Text($0.name).tag(Project?.some($0)) }
                    }
                    Picker("Goal", selection: Binding(
                        get: { task.goal },
                        set: { task.goal = $0; rescore() }
                    )) {
                        Text("None").tag(Goal?.none)
                        ForEach(goals) { Text($0.title).tag(Goal?.some($0)) }
                    }
                }

                Section("When") {
                    OptionalDatePicker(title: "Due date", date: Binding(
                        get: { task.dueDate },
                        set: { task.dueDate = $0; rescore() }
                    ))
                    if task.dueDate != nil {
                        Toggle("It's a firm commitment", isOn: Binding(
                            get: { task.isHardDeadline },
                            set: { task.isHardDeadline = $0; rescore() }
                        ))
                    }
                    Toggle("Estimate how long", isOn: $hasEstimate)
                    if hasEstimate {
                        DurationStepper(minutes: $estimateMinutes)
                    }
                }

                DisclosureGroup("More", isExpanded: $showsAdvanced) {
                    Picker("Status", selection: Binding(
                        get: { task.status },
                        set: { task.status = $0; rescore() }
                    )) {
                        ForEach([TaskStatus.inbox, .active, .waiting], id: \.self) {
                            Text($0.title).tag($0)
                        }
                    }
                    if task.status == .waiting {
                        TextField("Waiting on", text: $task.waitingOn)
                    }
                    Toggle("Someone's held up by this", isOn: Binding(
                        get: { task.othersAreWaiting },
                        set: { task.othersAreWaiting = $0; rescore() }
                    ))
                    Toggle("Someday", isOn: Binding(
                        get: { task.isSomeday },
                        set: { task.isSomeday = $0; rescore() }
                    ))

                    MultiSelectRow(title: "Roles", options: roles.map { ($0.id, $0.name) },
                                   selected: Set(task.roles.map(\.id))) { id in
                        toggleRole(id)
                    }
                    MultiSelectRow(title: "Life areas", options: areas.map { ($0.id, $0.name) },
                                   selected: Set(task.areas.map(\.id))) { id in
                        toggleArea(id)
                    }

                    NavigationLink("Depends on other work") {
                        DependencyPickerView(task: task, candidates: allTasks)
                    }

                    TextField("Link", text: $task.url)
                        .textContentType(.URL)
                        .keyboardType(.URL)
                        .autocapitalization(.none)
                }
            }
            .navigationTitle("Edit task")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        task.estimatedDuration = hasEstimate ? estimateMinutes * 60 : nil
                        rescore()
                        try? context.save()
                        dismiss()
                    }
                    .fontWeight(.semibold)
                }
            }
            .onAppear {
                hasEstimate = task.estimatedDuration != nil
                estimateMinutes = (task.estimatedDuration ?? 30 * 60) / 60
            }
        }
    }

    /// Rescoring on every edit keeps the badge honest while the user is still
    /// in the editor, rather than surprising them after they save.
    private func rescore() {
        SignalService().refresh(task)
    }

    private func toggleRole(_ id: UUID) {
        if let index = task.roles.firstIndex(where: { $0.id == id }) {
            task.roles.remove(at: index)
        } else if let role = roles.first(where: { $0.id == id }) {
            task.roles.append(role)
        }
    }

    private func toggleArea(_ id: UUID) {
        if let index = task.areas.firstIndex(where: { $0.id == id }) {
            task.areas.remove(at: index)
        } else if let area = areas.first(where: { $0.id == id }) {
            task.areas.append(area)
        }
    }
}

struct MultiSelectRow: View {
    let title: String
    let options: [(UUID, String)]
    let selected: Set<UUID>
    let onToggle: (UUID) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            Text(title)
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textSecondary)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: Theme.Spacing.s) {
                    ForEach(options, id: \.0) { option in
                        Button {
                            onToggle(option.0)
                            Haptics.selection()
                        } label: {
                            Chip(
                                title: option.1,
                                token: selected.contains(option.0) ? .blue : .slate,
                                isFilled: selected.contains(option.0)
                            )
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(selected.contains(option.0) ? .isSelected : [])
                    }
                }
            }
        }
        .padding(.vertical, Theme.Spacing.xxs)
    }
}

/// Picks what has to happen first.
///
/// The service refuses cycles, and the refusal is surfaced here rather than
/// failing quietly — two tasks each waiting on the other would leave both
/// permanently unreachable.
struct DependencyPickerView: View {
    let task: TaskItem
    let candidates: [TaskItem]

    @Environment(\.modelContext) private var context
    @State private var rejected = false

    private var available: [TaskItem] {
        candidates
            .filter { $0.id != task.id && $0.status.isOpen }
            .sorted { $0.title < $1.title }
    }

    var body: some View {
        List {
            if !task.blockedBy.isEmpty {
                Section("Waiting on") {
                    ForEach(task.blockedBy) { blocker in
                        HStack {
                            Text(blocker.title)
                            Spacer()
                            Button("Remove") {
                                TaskService(context: context).removeDependency(task, dependsOn: blocker)
                            }
                            .font(Theme.Typography.caption)
                        }
                    }
                }
            }

            Section("Add") {
                ForEach(available.filter { blocker in
                    !task.blockedBy.contains { $0.id == blocker.id }
                }) { candidate in
                    Button(candidate.title) {
                        let added = TaskService(context: context).addDependency(task, dependsOn: candidate)
                        if added {
                            Haptics.light()
                        } else {
                            rejected = true
                            Haptics.warning()
                        }
                    }
                    .foregroundStyle(Theme.Colors.textPrimary)
                }
            }
        }
        .navigationTitle("Depends on")
        .alert("That would go in a circle", isPresented: $rejected) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("These two would end up waiting on each other, and neither could ever start.")
        }
    }
}
