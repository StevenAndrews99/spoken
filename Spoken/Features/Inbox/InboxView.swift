import SwiftUI
import SwiftData
import SpokenKit

/// Where captured thoughts get decided on.
///
/// Processing is one item at a time with the decision right there: make it a
/// task, park it, or let it go. Anything that turns into a task can be given a
/// project and a date on the spot, but none of that is required to clear it.
struct InboxView: View {
    @Environment(\.modelContext) private var context
    @Query(
        filter: #Predicate<CaptureItem> { $0.processedAt == nil },
        sort: \CaptureItem.createdAt,
        order: .reverse
    )
    private var items: [CaptureItem]

    @State private var processing: CaptureItem?

    var body: some View {
        Group {
            if items.isEmpty {
                EmptyStateView(
                    symbolName: "tray",
                    title: "Inbox is clear",
                    message: "Anything you jot down lands here first, so you can write it now and decide later.",
                    showsMascot: true
                )
            } else {
                List {
                    Section {
                        ForEach(items) { item in
                            Button {
                                processing = item
                            } label: {
                                CaptureRow(item: item)
                            }
                            .buttonStyle(.plain)
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button(role: .destructive) {
                                    context.delete(item)
                                } label: {
                                    Label("Delete", systemImage: "trash")
                                }
                                Button {
                                    makeTask(from: item)
                                } label: {
                                    Label("Task", systemImage: "checkmark.circle")
                                }
                                .tint(Theme.Colors.accent)
                            }
                        }
                    } footer: {
                        Text("Tap anything to decide what it is.")
                            .font(Theme.Typography.caption)
                    }
                }
                .listStyle(.insetGrouped)
                .scrollContentBackground(.hidden)
            }
        }
        .background(Theme.Colors.background)
        .navigationTitle("Inbox")
        .navigationBarTitleDisplayMode(.large)
        .sheet(item: $processing) { item in
            ProcessCaptureView(item: item)
        }
    }

    /// The fast path: straight to a task, no sheet.
    private func makeTask(from item: CaptureItem) {
        TaskService(context: context).create(title: item.text, status: .active)
        item.processedAt = Date()
        item.kind = .task
        Haptics.light()
    }
}

struct CaptureRow: View {
    let item: CaptureItem

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            Image(systemName: item.kind.symbolName)
                .foregroundStyle(item.kind == .unsorted ? Theme.Colors.textTertiary : Theme.Colors.accent)
                .frame(width: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text(item.text)
                    .font(Theme.Typography.body)
                    .foregroundStyle(Theme.Colors.textPrimary)
                    .lineLimit(2)
                Text(Format.relativeDay(item.createdAt))
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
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

/// Turns one captured line into whatever it actually is.
struct ProcessCaptureView: View {
    @Bindable var item: CaptureItem

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @Query(sort: \Project.name) private var projects: [Project]

    @State private var title: String = ""
    @State private var selectedProject: Project?
    @State private var importance: Priority = .normal
    @State private var dueDate: Date?
    @State private var estimateMinutes: Double = 30

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Title", text: $title, axis: .vertical)
                        .lineLimit(1...4)
                }

                Section("What is it?") {
                    Picker("Kind", selection: $item.kind) {
                        ForEach([CaptureKind.task, .project, .goal, .purchase, .note], id: \.self) { kind in
                            Label(kind.title, systemImage: kind.symbolName).tag(kind)
                        }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }

                if item.kind == .task {
                    Section("Where does it belong?") {
                        Picker("Project", selection: $selectedProject) {
                            Text("None").tag(Project?.none)
                            ForEach(projects) { project in
                                Text(project.name).tag(Project?.some(project))
                            }
                        }
                        PriorityPicker(importance: $importance)
                        OptionalDatePicker(title: "Due", date: $dueDate)
                        DurationStepper(minutes: $estimateMinutes)
                    }
                }
            }
            .navigationTitle("Sort this out")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: process)
                        .fontWeight(.semibold)
                        .disabled(title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
                ToolbarItem(placement: .bottomBar) {
                    Button("Park for someday", action: park)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
            }
            .onAppear { title = item.text }
        }
    }

    private func process() {
        switch item.kind {
        case .task, .unsorted, .idea:
            let task = TaskService(context: context).create(
                title: title,
                project: selectedProject,
                status: .active,
                importance: importance,
                dueDate: dueDate,
                estimatedDuration: estimateMinutes * 60
            )
            item.resultingItemID = task.id

        case .project:
            let project = Project(name: title)
            context.insert(project)
            item.resultingItemID = project.id

        case .goal:
            let goal = Goal(title: title)
            context.insert(goal)
            item.resultingItemID = goal.id

        case .purchase:
            let purchase = PurchaseItem(name: title)
            purchase.list = PurchaseService(context: context).generalList()
            purchase.project = selectedProject
            context.insert(purchase)
            item.resultingItemID = purchase.id

        case .note:
            let note = Note(title: title, body: item.note)
            note.project = selectedProject
            context.insert(note)
            item.resultingItemID = note.id
        }

        item.processedAt = Date()
        Haptics.light()
        dismiss()
    }

    /// Parking is not deleting. It stops competing for attention, nothing more.
    private func park() {
        let task = TaskService(context: context).create(title: title, status: .active)
        task.isSomeday = true
        SignalService().refresh(task)
        item.kind = .task
        item.processedAt = Date()
        item.resultingItemID = task.id
        dismiss()
    }
}
