import SwiftUI
import SwiftData
import SpokenKit

/// A dedicated pass over the quieter work.
///
/// The tone here matters more than the mechanics. These items are not failures
/// and calling them noise to the user's face would be both rude and wrong — the
/// screen says "quieter" and offers a decision, because most of these are fine
/// things that simply are not for right now.
struct NoiseFilterView: View {
    @Environment(\.modelContext) private var context
    @Query private var allTasks: [TaskItem]

    @State private var handled: Set<UUID> = []

    private var items: [TaskItem] {
        SignalService()
            .lowSignalWork(from: allTasks)
            .filter { !handled.contains($0.id) }
    }

    var body: some View {
        Group {
            if items.isEmpty {
                EmptyStateView(
                    symbolName: "checkmark.circle",
                    title: "Nothing to sort",
                    message: "Your open work is all pulling in a useful direction right now.",
                    showsMascot: true
                )
            } else {
                List {
                    Section {
                        ForEach(items) { task in
                            NoiseFilterRow(
                                task: task,
                                onPromote: { promote(task) },
                                onLater: { scheduleLater(task) },
                                onSomeday: { park(task) },
                                onKeep: { keep(task) },
                                onDelete: { delete(task) }
                            )
                        }
                    } header: {
                        Text("\(items.count) quieter items")
                    } footer: {
                        Text("None of these are wrong. They're just not competing well for today.")
                            .font(Theme.Typography.caption)
                    }
                }
                .listStyle(.insetGrouped)
                .scrollContentBackground(.hidden)
            }
        }
        .background(Theme.Colors.background)
        .navigationTitle("Quieter work")
        .navigationBarTitleDisplayMode(.large)
    }

    private var service: TaskService { TaskService(context: context) }

    private func promote(_ task: TaskItem) {
        task.manualSignalBand = .high
        SignalService().refresh(task)
        finish(task)
    }

    private func scheduleLater(_ task: TaskItem) {
        let nextWeek = Calendar.current.date(byAdding: .day, value: 7, to: Date())
        service.postpone(task, to: nextWeek)
        finish(task)
    }

    private func park(_ task: TaskItem) {
        service.moveToSomeday(task)
        finish(task)
    }

    private func keep(_ task: TaskItem) {
        finish(task)
    }

    private func delete(_ task: TaskItem) {
        service.delete(task)
        finish(task)
    }

    /// Hides the row for this pass without re-sorting the list underneath the
    /// user's finger mid-review.
    private func finish(_ task: TaskItem) {
        Haptics.light()
        withAnimation(Theme.Motion.standard) {
            _ = handled.insert(task.id)
        }
    }
}

struct NoiseFilterRow: View {
    let task: TaskItem
    let onPromote: () -> Void
    let onLater: () -> Void
    let onSomeday: () -> Void
    let onKeep: () -> Void
    let onDelete: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            Text(task.title)
                .font(Theme.Typography.body)
                .foregroundStyle(Theme.Colors.textPrimary)

            HStack(spacing: Theme.Spacing.s) {
                if let project = task.project {
                    Chip(title: project.name, symbolName: "folder", token: project.colorToken)
                }
                if task.postponementCount > 0 {
                    Text("pushed \(task.postponementCount)×")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textTertiary)
                }
                Spacer(minLength: 0)
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: Theme.Spacing.s) {
                    Button("Keep", action: onKeep).buttonStyle(SoftButtonStyle(token: .slate))
                    Button("Promote", action: onPromote).buttonStyle(SoftButtonStyle(token: .blue))
                    Button("Later", action: onLater).buttonStyle(SoftButtonStyle(token: .sage))
                    Button("Someday", action: onSomeday).buttonStyle(SoftButtonStyle(token: .lavender))
                    Button("Delete", role: .destructive, action: onDelete)
                        .buttonStyle(SoftButtonStyle(token: .peach))
                }
                .padding(.vertical, Theme.Spacing.xxs)
            }
        }
        .padding(.vertical, Theme.Spacing.xs)
    }
}
