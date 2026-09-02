import Foundation

/// The parent project's contribution to a task's strategic alignment.
public struct ProjectSignalContext: Sendable, Equatable {
    public var priority: Priority
    public var isActive: Bool
    public var targetDate: Date?

    public init(priority: Priority, isActive: Bool = true, targetDate: Date? = nil) {
        self.priority = priority
        self.isActive = isActive
        self.targetDate = targetDate
    }
}

/// The related goal's contribution to a task's strategic alignment.
public struct GoalSignalContext: Sendable, Equatable {
    public var priority: Priority
    public var isActive: Bool
    public var targetDate: Date?
    /// 0...1 progress. Goals close to completion get a small closing nudge.
    public var progress: Double

    public init(priority: Priority, isActive: Bool = true, targetDate: Date? = nil, progress: Double = 0) {
        self.priority = priority
        self.isActive = isActive
        self.targetDate = targetDate
        self.progress = Scoring.unit(progress)
    }
}

/// Everything the Signal Engine needs to score one task.
///
/// This is a plain value type on purpose: the engine never touches SwiftData,
/// so it can be exercised exhaustively in tests and reused by a future
/// server-side or on-device intelligence layer.
public struct SignalInput: Sendable, Equatable {
    /// How consequential the outcome is, as declared by the user.
    public var importance: Priority
    public var dueDate: Date?
    /// A soft due date ("would like to") counts for less than a hard commitment.
    public var isHardDeadline: Bool
    public var estimatedDuration: TimeInterval?
    /// Number of other tasks that cannot start until this one is done.
    public var unlocksCount: Int
    /// True when this task has prerequisites that are not yet complete.
    public var isBlocked: Bool
    /// True when another person is waiting on this.
    public var othersAreWaiting: Bool
    /// How many times the user has pushed this forward.
    public var postponementCount: Int
    public var createdAt: Date
    public var project: ProjectSignalContext?
    public var goal: GoalSignalContext?
    /// Explicitly parked by the user. Always resolves to `.someday`.
    public var isSomeday: Bool
    /// A user override always wins over the calculation.
    public var manualBand: SignalBand?

    public init(
        importance: Priority = .normal,
        dueDate: Date? = nil,
        isHardDeadline: Bool = true,
        estimatedDuration: TimeInterval? = nil,
        unlocksCount: Int = 0,
        isBlocked: Bool = false,
        othersAreWaiting: Bool = false,
        postponementCount: Int = 0,
        createdAt: Date = Date(),
        project: ProjectSignalContext? = nil,
        goal: GoalSignalContext? = nil,
        isSomeday: Bool = false,
        manualBand: SignalBand? = nil
    ) {
        self.importance = importance
        self.dueDate = dueDate
        self.isHardDeadline = isHardDeadline
        self.estimatedDuration = estimatedDuration
        self.unlocksCount = unlocksCount
        self.isBlocked = isBlocked
        self.othersAreWaiting = othersAreWaiting
        self.postponementCount = postponementCount
        self.createdAt = createdAt
        self.project = project
        self.goal = goal
        self.isSomeday = isSomeday
        self.manualBand = manualBand
    }
}
