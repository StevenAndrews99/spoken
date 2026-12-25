import Foundation

/// How a project is trending. Deliberately five states rather than a bare
/// number, because "stalling" is the one a person needs to act on.
public enum MomentumState: Int, Codable, CaseIterable, Sendable, Comparable {
    case dormant = 0
    case stalling = 1
    case steady = 2
    case moving = 3
    case accelerating = 4

    public static func < (lhs: MomentumState, rhs: MomentumState) -> Bool {
        lhs.rawValue < rhs.rawValue
    }

    public var title: String {
        switch self {
        case .accelerating: return "Accelerating"
        case .moving: return "Moving"
        case .steady: return "Steady"
        case .stalling: return "Stalling"
        case .dormant: return "Dormant"
        }
    }

    public var summary: String {
        switch self {
        case .accelerating: return "Picking up speed."
        case .moving: return "Making steady progress."
        case .steady: return "Ticking along."
        case .stalling: return "Losing pace."
        case .dormant: return "Nothing has moved here in a while."
        }
    }
}

/// Something that happened on a project. Momentum is built from these rather
/// than from a task count, so that finishing one real milestone outweighs
/// clearing a pile of small chores.
public struct MomentumEvent: Sendable, Equatable {
    public enum Kind: Sendable, Equatable {
        case taskCompleted(signalScore: Double)
        case milestoneReached(importance: Priority)
        case kpiProgressed(normalizedDelta: Double)
        case focusSession(minutes: Double)
    }

    public var date: Date
    public var kind: Kind

    public init(date: Date, kind: Kind) {
        self.date = date
        self.kind = kind
    }

    /// How much this event moves the needle, before time decay.
    var energy: Double {
        switch kind {
        case .taskCompleted(let score):
            // Compressed so trivial completions contribute a token amount.
            let weight = Scoring.unit(score / 100)
            return 0.2 + 0.8 * pow(weight, 1.5)
        case .milestoneReached(let importance):
            return 3.0 + 3.0 * importance.normalized
        case .kpiProgressed(let delta):
            return 4.0 * Scoring.unit(delta)
        case .focusSession(let minutes):
            return min(1.5, max(0, minutes) / 60 * 0.5)
        }
    }
}

public struct MomentumInput: Sendable, Equatable {
    public var events: [MomentumEvent]
    /// Length of the trailing window, in days. The window immediately before it
    /// is used to derive the trend.
    public var windowDays: Int
    /// Open, high-signal work on this project that has not been touched.
    public var stalledTaskCount: Int
    public var targetDate: Date?

    public init(
        events: [MomentumEvent],
        windowDays: Int = 14,
        stalledTaskCount: Int = 0,
        targetDate: Date? = nil
    ) {
        self.events = events
        self.windowDays = windowDays
        self.stalledTaskCount = stalledTaskCount
        self.targetDate = targetDate
    }
}

public struct MomentumResult: Sendable, Equatable, Codable {
    /// 0...100 for the current window.
    public var score: Double
    /// Score for the preceding window, for the trend arrow.
    public var previousScore: Double
    public var state: MomentumState
    public var daysSinceLastActivity: Int?

    public var trend: Double { (score - previousScore).rounded(places: 1) }

    public init(score: Double, previousScore: Double, state: MomentumState, daysSinceLastActivity: Int?) {
        self.score = score
        self.previousScore = previousScore
        self.state = state
        self.daysSinceLastActivity = daysSinceLastActivity
    }
}
