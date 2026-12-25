import SwiftUI
import SwiftData
import SpokenKit

/// Creates or edits a project. Nothing beyond a name is required.
struct ProjectEditorView: View {
    let project: Project?

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @Query(sort: \Role.sortOrder) private var roles: [Role]
    @Query(sort: \LifeArea.sortOrder) private var areas: [LifeArea]

    @State private var name = ""
    @State private var detail = ""
    @State private var symbolName = "folder"
    @State private var token: PaletteToken = .blue
    @State private var status: ProjectStatus = .active
    @State private var priority: Priority = .normal
    @State private var targetDate: Date?
    @State private var selectedRoles: Set<UUID> = []
    @State private var selectedAreas: Set<UUID> = []

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Name", text: $name)
                    TextField("What is it?", text: $detail, axis: .vertical)
                        .lineLimit(1...4)
                }

                Section("Look") {
                    PaletteTokenPicker(token: $token)
                    SymbolPicker(symbolName: $symbolName, token: token)
                }

                Section("Priority and dates") {
                    PriorityPicker(importance: $priority, title: "How important is this project?")
                    Picker("Status", selection: $status) {
                        ForEach(ProjectStatus.allCases, id: \.self) { Text($0.title).tag($0) }
                    }
                    OptionalDatePicker(title: "Target date", date: $targetDate)
                }

                Section("Who and what this serves") {
                    MultiSelectRow(title: "Roles", options: roles.map { ($0.id, $0.name) }, selected: selectedRoles) { id in
                        selectedRoles.formSymmetricDifference([id])
                    }
                    MultiSelectRow(title: "Life areas", options: areas.map { ($0.id, $0.name) }, selected: selectedAreas) { id in
                        selectedAreas.formSymmetricDifference([id])
                    }
                }

                if let project {
                    Section {
                        Button("Delete project", role: .destructive) {
                            // Tasks and purchases survive by design; they simply
                            // lose their project.
                            context.delete(project)
                            dismiss()
                        }
                    } footer: {
                        Text("Tasks and purchases in this project won't be deleted — they'll just stop belonging to it.")
                    }
                }
            }
            .navigationTitle(project == nil ? "New project" : "Edit project")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .fontWeight(.semibold)
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear(perform: load)
        }
    }

    private func load() {
        guard let project else { return }
        name = project.name
        detail = project.detail
        symbolName = project.symbolName
        token = project.colorToken
        status = project.status
        priority = project.priority
        targetDate = project.targetDate
        selectedRoles = Set(project.roles.map(\.id))
        selectedAreas = Set(project.areas.map(\.id))
    }

    private func save() {
        let target = project ?? {
            let created = Project(name: name)
            context.insert(created)
            return created
        }()

        target.name = name
        target.detail = detail
        target.symbolName = symbolName
        target.colorToken = token
        target.status = status
        target.priority = priority
        target.targetDate = targetDate
        target.roles = roles.filter { selectedRoles.contains($0.id) }
        target.areas = areas.filter { selectedAreas.contains($0.id) }

        if status == .completed && target.completedAt == nil {
            target.completedAt = Date()
        }

        // Project priority feeds every child task's score, so a change here has
        // to propagate rather than wait for the next launch.
        let signal = SignalService()
        for task in target.tasks where task.status.isOpen {
            signal.refresh(task)
        }

        try? context.save()
        Haptics.light()
        dismiss()
    }
}
