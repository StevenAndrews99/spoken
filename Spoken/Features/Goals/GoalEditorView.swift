import SwiftUI
import SwiftData
import SpokenKit

struct GoalEditorView: View {
    let goal: Goal?

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @Query(sort: \Project.name) private var projects: [Project]
    @Query(sort: \Role.sortOrder) private var roles: [Role]
    @Query(sort: \LifeArea.sortOrder) private var areas: [LifeArea]

    @State private var title = ""
    @State private var detail = ""
    @State private var motivation = ""
    @State private var kind: GoalKind = .completion
    @State private var status: GoalStatus = .active
    @State private var priority: Priority = .high
    @State private var token: PaletteToken = .lavender
    @State private var targetDate: Date?
    @State private var hasTargetValue = false
    @State private var targetValue: Double = 10
    @State private var unit = ""
    @State private var selectedProjects: Set<UUID> = []
    @State private var selectedRoles: Set<UUID> = []
    @State private var selectedAreas: Set<UUID> = []

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("What outcome are you working toward?", text: $title, axis: .vertical)
                        .lineLimit(1...3)
                    TextField("Details", text: $detail, axis: .vertical)
                        .lineLimit(1...4)
                }

                Section {
                    TextField("Because…", text: $motivation, axis: .vertical)
                        .lineLimit(2...5)
                } header: {
                    Text("Why does this matter?")
                } footer: {
                    Text("This comes back during planning, when the work stops feeling exciting.")
                }

                Section("Shape") {
                    Picker("Kind", selection: $kind) {
                        ForEach(GoalKind.allCases, id: \.self) { Text($0.title).tag($0) }
                    }
                    PriorityPicker(importance: $priority)
                    Picker("Status", selection: $status) {
                        ForEach(GoalStatus.allCases, id: \.self) { Text($0.title).tag($0) }
                    }
                    OptionalDatePicker(title: "Target date", date: $targetDate)
                    PaletteTokenPicker(token: $token)
                }

                Section("Measure it") {
                    Toggle("Track a number", isOn: $hasTargetValue)
                    if hasTargetValue {
                        HStack {
                            Text("Target")
                            Spacer()
                            TextField("Target", value: $targetValue, format: .number)
                                .keyboardType(.decimalPad)
                                .multilineTextAlignment(.trailing)
                                .frame(width: 110)
                        }
                        TextField("Unit (customers, kg, hours…)", text: $unit)
                    }
                }

                Section("Connections") {
                    MultiSelectRow(title: "Projects", options: projects.map { ($0.id, $0.name) }, selected: selectedProjects) {
                        selectedProjects.formSymmetricDifference([$0])
                    }
                    MultiSelectRow(title: "Roles", options: roles.map { ($0.id, $0.name) }, selected: selectedRoles) {
                        selectedRoles.formSymmetricDifference([$0])
                    }
                    MultiSelectRow(title: "Life areas", options: areas.map { ($0.id, $0.name) }, selected: selectedAreas) {
                        selectedAreas.formSymmetricDifference([$0])
                    }
                }

                if let goal {
                    Section {
                        Button("Delete goal", role: .destructive) {
                            context.delete(goal)
                            dismiss()
                        }
                    }
                }
            }
            .navigationTitle(goal == nil ? "New goal" : "Edit goal")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .fontWeight(.semibold)
                        .disabled(title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear(perform: load)
        }
    }

    private func load() {
        guard let goal else { return }
        title = goal.title
        detail = goal.detail
        motivation = goal.motivation
        kind = goal.kind
        status = goal.status
        priority = goal.priority
        token = goal.colorToken
        targetDate = goal.targetDate
        hasTargetValue = goal.targetValue != nil
        targetValue = goal.targetValue ?? 10
        unit = goal.unit
        selectedProjects = Set(goal.projects.map(\.id))
        selectedRoles = Set(goal.roles.map(\.id))
        selectedAreas = Set(goal.areas.map(\.id))
    }

    private func save() {
        let target = goal ?? {
            let created = Goal(title: title)
            context.insert(created)
            return created
        }()

        target.title = title
        target.detail = detail
        target.motivation = motivation
        target.kind = kind
        target.status = status
        target.priority = priority
        target.colorToken = token
        target.targetDate = targetDate
        target.targetValue = hasTargetValue ? targetValue : nil
        target.unit = unit
        target.projects = projects.filter { selectedProjects.contains($0.id) }
        target.roles = roles.filter { selectedRoles.contains($0.id) }
        target.areas = areas.filter { selectedAreas.contains($0.id) }

        if status == .completed && target.completedAt == nil {
            target.completedAt = Date()
            let award = GamificationService(context: context)
                .award(.goalCompleted(importance: target.priority))
            ActivityLog(context: context).record(
                .goalCompleted,
                title: target.title,
                experience: award.amount,
                priority: target.priority,
                goal: target
            )
            Haptics.milestone()
        }

        // Goal priority feeds task scores, so propagate the change now.
        let signal = SignalService()
        for task in target.tasks where task.status.isOpen {
            signal.refresh(task)
        }

        try? context.save()
        dismiss()
    }
}
