import SwiftUI
import SpokenKit

/// One task in a list.
///
/// The row shows only what is set: a bare task with a title shows a title. Due
/// dates, estimates, projects and blockers appear as they are filled in, which
/// keeps simple work looking simple.
struct TaskRow: View {
    let task: TaskItem
    var showsProject: Bool = true
    var showsSignal: Bool = true
    var onToggle: (() -> Void)?

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(alignment: .top, spacing: Theme.Spacing.m) {
            completionButton

            VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                Text(task.title)
                    .font(Theme.Typography.body)
                    .foregroundStyle(task.isComplete ? Theme.Colors.textTertiary : Theme.Colors.textPrimary)
                    .strikethrough(task.isComplete, color: Theme.Colors.textTertiary)
                    .lineLimit(2)

                if !metadata.isEmpty {
                    metadataRow
                }
            }

            Spacer(minLength: Theme.Spacing.s)

            if showsSignal, !task.isComplete {
                SignalBadge(
                    band: task.signalBand,
                    isOverridden: task.manualSignalBand != nil,
                    style: .dot
                )
                .padding(.top, 6)
            }
        }
        .padding(.vertical, Theme.Spacing.xs)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibilityLabel)
        .accessibilityAddTraits(task.isComplete ? .isSelected : [])
    }

    private var completionButton: some View {
        Button {
            onToggle?()
        } label: {
            Image(systemName: task.isComplete ? "checkmark.circle.fill" : "circle")
                .font(.title3)
                .foregroundStyle(task.isComplete ? task.signalBand.color.color : Theme.Colors.textTertiary)
                .symbolEffect(.bounce, value: task.isComplete)
                // A 44pt target even though the glyph is smaller.
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .offset(x: -Theme.Spacing.m, y: -Theme.Spacing.s)
        .frame(width: 24, height: 28, alignment: .topLeading)
        .accessibilityLabel(task.isComplete ? "Mark not done" : "Mark done")
        .disabled(onToggle == nil)
    }

    private var metadataRow: some View {
        HStack(spacing: Theme.Spacing.s) {
            ForEach(metadata, id: \.self) { item in
                item.view
            }
        }
    }

    /// Only the fields the user actually filled in.
    private var metadata: [TaskRowDetail] {
        var items: [TaskRowDetail] = []

        if task.isBlocked {
            items.append(.blocked(task.openBlockers.count))
        }
        if showsProject, let project = task.project {
            items.append(.project(project.name, project.colorToken))
        }
        if let dueDate = task.dueDate, !task.isComplete {
            items.append(.due(dueDate, isOverdue: task.isOverdue))
        }
        if let scheduledStart = task.scheduledStart, !task.isComplete {
            items.append(.scheduled(scheduledStart))
        }
        if let estimate = task.estimatedDuration, !task.isComplete {
            items.append(.estimate(estimate))
        }
        if !task.subtasks.isEmpty {
            items.append(.subtasks(
                done: task.subtasks.filter(\.isComplete).count,
                total: task.subtasks.count
            ))
        }
        if task.status == .waiting, !task.waitingOn.isEmpty {
            items.append(.waiting(task.waitingOn))
        }
        return items
    }

    private var accessibilityLabel: String {
        var parts = [task.title]
        if task.isComplete { parts.append("completed") }
        if task.isBlocked { parts.append("blocked by \(task.openBlockers.count) items") }
        if let project = task.project { parts.append("in \(project.name)") }
        if let dueDate = task.dueDate, !task.isComplete {
            parts.append(task.isOverdue ? "overdue, was due \(Format.relativeDay(dueDate))" : "due \(Format.relativeDay(dueDate))")
        }
        if !task.isComplete { parts.append(task.signalBand.title) }
        return parts.joined(separator: ", ")
    }
}

/// The small facts shown beneath a task title.
enum TaskRowDetail: Hashable {
    case project(String, PaletteToken)
    case due(Date, isOverdue: Bool)
    case scheduled(Date)
    case estimate(TimeInterval)
    case subtasks(done: Int, total: Int)
    case blocked(Int)
    case waiting(String)

    @ViewBuilder var view: some View {
        switch self {
        case .project(let name, let token):
            Chip(title: name, symbolName: "folder", token: token)

        case .due(let date, let isOverdue):
            Label(Format.relativeDay(date), systemImage: "calendar")
                .font(Theme.Typography.caption)
                .foregroundStyle(isOverdue ? PaletteToken.peach.color : Theme.Colors.textSecondary)

        case .scheduled(let date):
            Label(Format.time(date), systemImage: "clock")
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textSecondary)

        case .estimate(let interval):
            Text(Format.duration(interval))
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)

        case .subtasks(let done, let total):
            Text("\(done)/\(total)")
                .font(Theme.Typography.caption)
                .monospacedDigit()
                .foregroundStyle(Theme.Colors.textTertiary)

        case .blocked(let count):
            Label(count == 1 ? "Waiting on 1" : "Waiting on \(count)", systemImage: "lock")
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)

        case .waiting(let who):
            Label(who, systemImage: "person")
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
        }
    }
}
