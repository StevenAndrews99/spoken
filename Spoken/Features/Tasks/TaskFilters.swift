import Foundation
import SpokenKit

/// The saved views a person actually asks for.
///
/// Applied in memory rather than as `#Predicate`, because several of them
/// depend on computed state — whether a task is blocked, what band its cached
/// score falls in — that the store cannot express.
enum TaskFilter: String, CaseIterable, Identifiable, Sendable {
    case today
    case highSignal
    case overdue
    case upcoming
    case quickWins
    case deepWork
    case waiting
    case blocked
    case someday
    case inbox
    case completed
    case all

    var id: String { rawValue }

    var title: String {
        switch self {
        case .today: return "Today"
        case .highSignal: return "High signal"
        case .overdue: return "Overdue"
        case .upcoming: return "Upcoming"
        case .quickWins: return "Quick wins"
        case .deepWork: return "Deep work"
        case .waiting: return "Waiting"
        case .blocked: return "Blocked"
        case .someday: return "Someday"
        case .inbox: return "Unsorted"
        case .completed: return "Completed"
        case .all: return "Everything"
        }
    }

    var symbolName: String {
        switch self {
        case .today: return "sun.max"
        case .highSignal: return "waveform"
        case .overdue: return "exclamationmark.circle"
        case .upcoming: return "calendar"
        case .quickWins: return "bolt"
        case .deepWork: return "scope"
        case .waiting: return "person.badge.clock"
        case .blocked: return "lock"
        case .someday: return "moon.stars"
        case .inbox: return "tray"
        case .completed: return "checkmark.circle"
        case .all: return "list.bullet"
        }
    }

    /// The ones worth putting on the filter bar. The rest are reachable, just
    /// not shouting.
    static var primary: [TaskFilter] {
        [.today, .highSignal, .overdue, .upcoming, .quickWins, .deepWork, .waiting, .someday, .completed]
    }

    func matches(_ task: TaskItem, now: Date = Date(), calendar: Calendar = .current) -> Bool {
        let today = calendar.startOfDay(for: now)
        let tomorrow = calendar.date(byAdding: .day, value: 1, to: today) ?? now

        switch self {
        case .today:
            guard task.status.isOpen, !task.isSomeday else { return false }
            if let due = task.dueDate, due < tomorrow { return true }
            if let start = task.scheduledStart, start >= today, start < tomorrow { return true }
            return false

        case .highSignal:
            return task.status.isOpen && !task.isSomeday && task.signalBand >= .high

        case .overdue:
            return task.isOverdue

        case .upcoming:
            guard task.status.isOpen, !task.isSomeday, let due = task.dueDate else { return false }
            return due >= tomorrow

        case .quickWins:
            guard task.status.isOpen, !task.isSomeday, !task.isBlocked else { return false }
            guard let estimate = task.estimatedDuration else { return false }
            return estimate <= 15 * 60

        case .deepWork:
            guard task.status.isOpen, !task.isSomeday else { return false }
            guard let estimate = task.estimatedDuration else { return false }
            return estimate >= 90 * 60

        case .waiting:
            return task.status == .waiting

        case .blocked:
            return task.status.isOpen && task.isBlocked

        case .someday:
            return task.isSomeday && task.status != .archived

        case .inbox:
            return task.status == .inbox

        case .completed:
            return task.status == .completed

        case .all:
            return task.status != .archived
        }
    }

    /// How the results should be ordered. Completed work reads best newest
    /// first; open work reads best by what matters most.
    var sortsByCompletion: Bool { self == .completed }
}

extension Array where Element == TaskItem {
    /// Applies a filter and sorts the result sensibly for that filter.
    func filtered(by filter: TaskFilter, now: Date = Date(), calendar: Calendar = .current) -> [TaskItem] {
        let matched = self.filter { filter.matches($0, now: now, calendar: calendar) }
        if filter.sortsByCompletion {
            return matched.sorted { ($0.completedAt ?? .distantPast) > ($1.completedAt ?? .distantPast) }
        }
        return matched.sorted { lhs, rhs in
            if lhs.isComplete != rhs.isComplete { return !lhs.isComplete }
            if lhs.signalScore != rhs.signalScore { return lhs.signalScore > rhs.signalScore }
            return (lhs.dueDate ?? .distantFuture) < (rhs.dueDate ?? .distantFuture)
        }
    }
}
