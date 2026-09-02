import SwiftUI
import SwiftData
import SpokenKit

/// A filterable list of tasks, used for every saved view.
struct TaskListView: View {
    var initialFilter: TaskFilter = .today
    var project: Project?
    var goal: Goal?
    var titleOverride: String?

    @Environment(\.modelContext) private var context
    @Environment(AppModel.self) private var model
    @Query private var allTasks: [TaskItem]

    @State private var filter: TaskFilter = .today
    @State private var editingTask: TaskItem?

    private var tasks: [TaskItem] {
        var candidates = allTasks
        if let project { candidates = candidates.filter { $0.project?.id == project.id } }
        if let goal { candidates = candidates.filter { $0.goal?.id == goal.id } }
        return candidates.filtered(by: filter)
    }

    var body: some View {
        VStack(spacing: 0) {
            filterBar

            if tasks.isEmpty {
                Spacer(minLength: 0)
                EmptyStateView(
                    symbolName: filter.symbolName,
                    title: emptyTitle,
                    message: emptyMessage,
                    actionTitle: "Add a task",
                    action: { model.isShowingQuickCapture = true }
                )
                Spacer(minLength: 0)
            } else {
                List {
                    ForEach(tasks) { task in
                        NavigationLink(value: task) {
                            TaskRow(task: task, showsProject: project == nil, onToggle: { toggle(task) })
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            Button(role: .destructive) {
                                TaskService(context: context).delete(task)
                            } label: {
                                Label("Delete", systemImage: "trash")
                            }
                            Button {
                                TaskService(context: context).moveToSomeday(task)
                            } label: {
                                Label("Someday", systemImage: "moon.stars")
                            }
                            .tint(PaletteToken.lavender.color)
                        }
                        .swipeActions(edge: .leading) {
                            Button {
                                let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: Date())
                                TaskService(context: context).postpone(task, to: tomorrow)
                            } label: {
                                Label("Tomorrow", systemImage: "arrow.turn.up.right")
                            }
                            .tint(PaletteToken.sage.color)
                        }
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
            }
        }
        .background(Theme.Colors.background)
        .navigationTitle(titleOverride ?? filter.title)
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: TaskItem.self) { TaskDetailView(task: $0) }
        .onAppear { filter = initialFilter }
    }

    private var filterBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Spacing.s) {
                ForEach(TaskFilter.primary) { option in
                    Button {
                        withAnimation(Theme.Motion.quick) { filter = option }
                        Haptics.selection()
                    } label: {
                        Chip(
                            title: option.title,
                            symbolName: option.symbolName,
                            token: option == filter ? .blue : .slate,
                            isFilled: option == filter
                        )
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(option == filter ? .isSelected : [])
                }
            }
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.vertical, Theme.Spacing.s)
        }
        .background(Theme.Colors.background)
    }

    private var emptyTitle: String {
        switch filter {
        case .today: return "Nothing due today"
        case .highSignal: return "No high-signal work"
        case .overdue: return "Nothing overdue"
        case .completed: return "Nothing finished yet"
        case .someday: return "Nothing parked"
        default: return "Nothing here"
        }
    }

    private var emptyMessage: String {
        switch filter {
        case .today: return "A clear day. Worth protecting."
        case .overdue: return "Everything is still inside its window."
        case .someday: return "Things you park for later will show up here."
        case .completed: return "Finished work collects here as you go."
        default: return "What's the next thing that would move this forward?"
        }
    }

    private func toggle(_ task: TaskItem) {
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
}
