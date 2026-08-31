import Foundation
import SwiftData
import SpokenKit

/// A single action.
///
/// Named `TaskItem` rather than `Task` to stay out of the way of Swift
/// Concurrency's `Task`, which would otherwise need disambiguating on every
/// line of async code in the app.
///
/// Most of these properties are optional or defaulted. Simple tasks must stay
/// simple: a title alone is a perfectly valid task, and everything else is
/// progressively disclosed in the editor.
@Model
final class TaskItem {
    var id: UUID = UUID()
    var title: String = ""
    var detail: String = ""
    var statusRaw: String = TaskStatus.inbox.rawValue
    /// How consequential the outcome is. Feeds the Signal Engine; it is not
    /// itself the signal score.
    var importanceRaw: Int = Priority.normal.rawValue
    var isSomeday: Bool = false

    var dueDate: Date?
    /// A soft due date is a wish; a hard one is a commitment. They press
    /// differently on the score.
    var isHardDeadline: Bool = true
    var scheduledStart: Date?
    var scheduledEnd: Date?
    var estimatedDuration: TimeInterval?
    var actualDuration: TimeInterval?

    var postponementCount: Int = 0
    var lastPostponedAt: Date?
    /// The day this was last planned for, so the app can tell "done when I said
    /// I would" from "done eventually".
    var plannedForDate: Date?

    var createdAt: Date = Date()
    var completedAt: Date?
    var archivedAt: Date?

    /// Who this is waiting on, when the status is `.waiting`.
    var waitingOn: String = ""
    /// Someone else is held up until this is done. Distinct from `unlocks`,
    /// which is about other tasks rather than other people.
    var othersAreWaiting: Bool = false
    var url: String = ""
    var notes: String = ""
    var sortOrder: Int = 0

    // MARK: Cached signal
    //
    // The score is recomputed by `SignalService` on write and on day rollover,
    // never inside a SwiftUI body. Storing it keeps sorting cheap and lets the
    // weekly review look back at what the score was at the time.
    var signalScore: Double = 0
    var signalBandRaw: Int = SignalBand.noise.rawValue
    var signalUpdatedAt: Date?
    /// Set when the user disagrees with the engine. Always wins.
    var manualSignalBandRaw: Int?

    // MARK: Recurrence
    var recurrenceData: Data?
    var recurrenceStartDate: Date?

    var project: Project?
    var goal: Goal?

    @Relationship(deleteRule: .nullify, inverse: \Role.tasks)
    var roles: [Role] = []

    @Relationship(deleteRule: .nullify, inverse: \LifeArea.tasks)
    var areas: [LifeArea] = []

    @Relationship(deleteRule: .nullify, inverse: \Tag.tasks)
    var tags: [Tag] = []

    @Relationship(deleteRule: .cascade, inverse: \Subtask.task)
    var subtasks: [Subtask] = []

    @Relationship(deleteRule: .cascade, inverse: \TimeBlock.task)
    var timeBlocks: [TimeBlock] = []

    /// Work that must finish before this can start.
    @Relationship(deleteRule: .nullify, inverse: \TaskItem.unlocks)
    var blockedBy: [TaskItem] = []
    /// Work that this one is holding up. Feeds the leverage factor.
    var unlocks: [TaskItem] = []

    init(
        title: String,
        detail: String = "",
        status: TaskStatus = .inbox,
        importance: Priority = .normal,
        dueDate: Date? = nil,
        estimatedDuration: TimeInterval? = nil
    ) {
        self.title = title
        self.detail = detail
        self.statusRaw = status.rawValue
        self.importanceRaw = importance.rawValue
        self.dueDate = dueDate
        self.estimatedDuration = estimatedDuration
    }

    var status: TaskStatus {
        get { TaskStatus(rawValue: statusRaw) ?? .inbox }
        set { statusRaw = newValue.rawValue }
    }

    var importance: Priority {
        get { Priority(rawValue: importanceRaw) ?? .normal }
        set { importanceRaw = newValue.rawValue }
    }

    var signalBand: SignalBand {
        get { SignalBand(rawValue: signalBandRaw) ?? .noise }
        set { signalBandRaw = newValue.rawValue }
    }

    var manualSignalBand: SignalBand? {
        get { manualSignalBandRaw.flatMap(SignalBand.init(rawValue:)) }
        set { manualSignalBandRaw = newValue?.rawValue }
    }

    var recurrenceRule: RecurrenceRule? {
        get {
            guard let recurrenceData else { return nil }
            return try? JSONDecoder().decode(RecurrenceRule.self, from: recurrenceData)
        }
        set { recurrenceData = newValue.flatMap { try? JSONEncoder().encode($0) } }
    }

    var isComplete: Bool { status == .completed }

    /// True when something else has to happen first.
    var isBlocked: Bool {
        blockedBy.contains { $0.status.isOpen }
    }

    var openBlockers: [TaskItem] {
        blockedBy.filter { $0.status.isOpen }
    }

    var isOverdue: Bool {
        guard status.isOpen, let dueDate else { return false }
        return dueDate < Date()
    }

    var subtaskProgress: Double {
        guard !subtasks.isEmpty else { return 0 }
        return Double(subtasks.filter(\.isComplete).count) / Double(subtasks.count)
    }

    /// The duration used wherever a real estimate is missing.
    var effectiveDuration: TimeInterval {
        estimatedDuration ?? 30 * 60
    }

    /// The spokes this task's effort should be credited to, roles and areas
    /// together. Effort is split between them rather than double-counted.
    var wheelSpokeIDs: [UUID] {
        roles.map(\.id) + areas.map(\.id)
    }
}

@Model
final class Subtask {
    var id: UUID = UUID()
    var title: String = ""
    var isComplete: Bool = false
    var completedAt: Date?
    var sortOrder: Int = 0
    var createdAt: Date = Date()

    var task: TaskItem?

    init(title: String, sortOrder: Int = 0) {
        self.title = title
        self.sortOrder = sortOrder
    }
}

/// A routine the user wants to keep up, tracked by consistency rather than
/// completion. Habits never expire and never count as overdue.
@Model
final class Habit {
    var id: UUID = UUID()
    var title: String = ""
    var detail: String = ""
    var symbolName: String = "repeat"
    var colorTokenRaw: String = PaletteToken.mint.rawValue
    var recurrenceData: Data?
    var createdAt: Date = Date()
    var isActive: Bool = true
    var sortOrder: Int = 0

    /// How many times per period the user is aiming for.
    var targetPerPeriod: Int = 1

    var role: Role?
    var area: LifeArea?
    var goal: Goal?

    @Relationship(deleteRule: .cascade, inverse: \HabitCompletion.habit)
    var completions: [HabitCompletion] = []

    init(
        title: String,
        detail: String = "",
        symbolName: String = "repeat",
        colorToken: PaletteToken = .mint,
        targetPerPeriod: Int = 1
    ) {
        self.title = title
        self.detail = detail
        self.symbolName = symbolName
        self.colorTokenRaw = colorToken.rawValue
        self.targetPerPeriod = targetPerPeriod
    }

    var colorToken: PaletteToken {
        get { PaletteToken(rawValue: colorTokenRaw) ?? .mint }
        set { colorTokenRaw = newValue.rawValue }
    }

    var recurrenceRule: RecurrenceRule? {
        get {
            guard let recurrenceData else { return nil }
            return try? JSONDecoder().decode(RecurrenceRule.self, from: recurrenceData)
        }
        set { recurrenceData = newValue.flatMap { try? JSONEncoder().encode($0) } }
    }

    func isComplete(on day: Date, calendar: Calendar = .current) -> Bool {
        completions.contains { calendar.isDate($0.completedAt, inSameDayAs: day) }
    }

    func completionCount(in range: Range<Date>) -> Int {
        completions.filter { range.contains($0.completedAt) }.count
    }
}

@Model
final class HabitCompletion {
    var id: UUID = UUID()
    var completedAt: Date = Date()

    var habit: Habit?

    init(completedAt: Date = Date()) {
        self.completedAt = completedAt
    }
}
