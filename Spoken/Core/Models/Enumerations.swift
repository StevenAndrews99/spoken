import Foundation
import SpokenKit

// MARK: - Lifecycle

public enum ProjectStatus: String, Codable, CaseIterable, Sendable {
    case idea
    case active
    case paused
    case completed
    case archived

    public var title: String {
        switch self {
        case .idea: return "Idea"
        case .active: return "Active"
        case .paused: return "Paused"
        case .completed: return "Completed"
        case .archived: return "Archived"
        }
    }

    /// Only live work feeds Today's Signal and the dashboards.
    public var isLive: Bool { self == .active }
    public var isOpen: Bool { self == .idea || self == .active || self == .paused }
}

public enum GoalStatus: String, Codable, CaseIterable, Sendable {
    case notStarted
    case active
    case paused
    case completed
    case abandoned

    public var title: String {
        switch self {
        case .notStarted: return "Not started"
        case .active: return "Active"
        case .paused: return "Paused"
        case .completed: return "Completed"
        case .abandoned: return "Abandoned"
        }
    }

    public var isOpen: Bool { self == .notStarted || self == .active || self == .paused }
}

public enum TaskStatus: String, Codable, CaseIterable, Sendable {
    /// Captured but not yet given a home.
    case inbox
    case active
    /// Delegated or blocked on someone else.
    case waiting
    case completed
    case archived

    public var title: String {
        switch self {
        case .inbox: return "Inbox"
        case .active: return "Active"
        case .waiting: return "Waiting"
        case .completed: return "Completed"
        case .archived: return "Archived"
        }
    }

    public var isOpen: Bool { self == .inbox || self == .active || self == .waiting }
}

public enum GoalKind: String, Codable, CaseIterable, Sendable {
    /// Reach a number: save $10,000.
    case target
    /// Do something a set number of times: exercise four times a week.
    case frequency
    /// Finish a thing: release the app.
    case completion
    /// Keep a standard: stay under budget.
    case maintenance

    public var title: String {
        switch self {
        case .target: return "Reach a number"
        case .frequency: return "Do it regularly"
        case .completion: return "Finish something"
        case .maintenance: return "Keep it up"
        }
    }
}

// MARK: - Measurement

/// Which way is good. A bug count going down is progress; revenue going down is not.
public enum MetricDirection: String, Codable, CaseIterable, Sendable {
    case increase
    case decrease

    public var title: String {
        switch self {
        case .increase: return "Higher is better"
        case .decrease: return "Lower is better"
        }
    }
}

public enum MetricCadence: String, Codable, CaseIterable, Sendable {
    case daily
    case weekly
    case monthly
    case quarterly
    case oneOff

    public var title: String {
        switch self {
        case .daily: return "Daily"
        case .weekly: return "Weekly"
        case .monthly: return "Monthly"
        case .quarterly: return "Quarterly"
        case .oneOff: return "One off"
        }
    }
}

// MARK: - Capture

/// What a captured line turned out to be. Everything starts `.unsorted` —
/// deciding is a separate, later act from writing it down.
public enum CaptureKind: String, Codable, CaseIterable, Sendable {
    case unsorted
    case task
    case idea
    case goal
    case project
    case purchase
    case note

    public var title: String {
        switch self {
        case .unsorted: return "Unsorted"
        case .task: return "Task"
        case .idea: return "Idea"
        case .goal: return "Goal"
        case .project: return "Project"
        case .purchase: return "Purchase"
        case .note: return "Note"
        }
    }

    public var symbolName: String {
        switch self {
        case .unsorted: return "tray"
        case .task: return "checkmark.circle"
        case .idea: return "lightbulb"
        case .goal: return "target"
        case .project: return "folder"
        case .purchase: return "cart"
        case .note: return "note.text"
        }
    }
}

// MARK: - Time

/// How a block of time was meant to be spent.
///
/// `rest`, `family` and `recovery` are first-class here, not an absence of
/// work. A week with a lot of them is not a failed week.
public enum TimeBlockKind: String, Codable, CaseIterable, Sendable {
    case focus
    case admin
    case meeting
    case rest
    case family
    case recovery
    case recreation
    case unstructured

    public var title: String {
        switch self {
        case .focus: return "Focus"
        case .admin: return "Admin"
        case .meeting: return "Meeting"
        case .rest: return "Rest"
        case .family: return "Family"
        case .recovery: return "Recovery"
        case .recreation: return "Recreation"
        case .unstructured: return "Unstructured"
        }
    }

    /// Time the user meant to spend this way. Excluded from the Signal Ratio
    /// so that resting never reads as noise.
    public var isIntentionalTime: Bool {
        switch self {
        case .rest, .family, .recovery, .recreation, .unstructured: return true
        case .focus, .admin, .meeting: return false
        }
    }

    public var symbolName: String {
        switch self {
        case .focus: return "scope"
        case .admin: return "tray.full"
        case .meeting: return "person.2"
        case .rest: return "moon.zzz"
        case .family: return "house"
        case .recovery: return "heart"
        case .recreation: return "figure.hiking"
        case .unstructured: return "cloud"
        }
    }
}

/// What the user did, kept as an append-only trail. Momentum, the wheel and
/// the weekly review are all derived from these records rather than from
/// mutable counters, so history stays truthful.
public enum ActivityKind: String, Codable, CaseIterable, Sendable {
    case taskCompleted
    case taskCreated
    case taskPostponed
    case milestoneReached
    case goalProgressed
    case goalCompleted
    case kpiRecorded
    case focusSessionCompleted
    case habitCompleted
    case purchaseMade
    case dailyPlanCompleted
    case weeklyPlanCompleted
    case weeklyReviewCompleted
    case intentionalTimeLogged
}

public enum PlanningRhythm: String, Codable, CaseIterable, Sendable {
    case dailyAndWeekly
    case weeklyOnly
    case light

    public var title: String {
        switch self {
        case .dailyAndWeekly: return "Daily and weekly"
        case .weeklyOnly: return "Weekly only"
        case .light: return "Keep it light"
        }
    }

    public var detail: String {
        switch self {
        case .dailyAndWeekly: return "A quick plan each morning, a fuller one each week."
        case .weeklyOnly: return "One planning session a week, nothing daily."
        case .light: return "No prompts. Plan when you feel like it."
        }
    }
}
