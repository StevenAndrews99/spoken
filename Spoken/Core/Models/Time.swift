import Foundation
import SwiftData
import SpokenKit

/// A block of time set aside for something.
///
/// A task and its time block stay separate objects with a link between them:
/// the task is the action, the block is the allocation. Rescheduling a block
/// must never look like completing work, and deleting a block must never
/// destroy the task.
@Model
final class TimeBlock {
    var id: UUID = UUID()
    var title: String = ""
    var startDate: Date = Date()
    var endDate: Date = Date()
    var kindRaw: String = TimeBlockKind.focus.rawValue
    var notes: String = ""
    var createdAt: Date = Date()

    /// Identifier of the mirrored EventKit event, when the user chose to write
    /// this block to their calendar. Nil means it lives only in the app.
    var calendarEventIdentifier: String?

    var task: TaskItem?
    var project: Project?
    var goal: Goal?

    init(
        title: String,
        startDate: Date,
        endDate: Date,
        kind: TimeBlockKind = .focus
    ) {
        self.title = title
        self.startDate = startDate
        self.endDate = endDate
        self.kindRaw = kind.rawValue
    }

    var kind: TimeBlockKind {
        get { TimeBlockKind(rawValue: kindRaw) ?? .focus }
        set { kindRaw = newValue.rawValue }
    }

    var duration: TimeInterval { max(0, endDate.timeIntervalSince(startDate)) }

    var isIntentionalTime: Bool { kind.isIntentionalTime }

    func overlaps(_ other: TimeBlock) -> Bool {
        startDate < other.endDate && other.startDate < endDate
    }
}

/// A stretch of deliberate work on one task.
@Model
final class FocusSession {
    var id: UUID = UUID()
    var startedAt: Date = Date()
    var endedAt: Date?
    /// What the user set out to do, in minutes. Nil for an open-ended session.
    var plannedDuration: TimeInterval?
    var wasCompleted: Bool = false
    var notes: String = ""

    var task: TaskItem?
    var project: Project?

    init(startedAt: Date = Date(), plannedDuration: TimeInterval? = nil) {
        self.startedAt = startedAt
        self.plannedDuration = plannedDuration
    }

    var duration: TimeInterval {
        guard let endedAt else { return 0 }
        return max(0, endedAt.timeIntervalSince(startedAt))
    }

    var isRunning: Bool { endedAt == nil }
}
