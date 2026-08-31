import Foundation

/// The factors the engine reasons about. Kept as an enum so the UI can explain
/// a score ("this is high because it unblocks three other tasks") without
/// hard-coding strings next to the maths.
public enum SignalFactor: String, Codable, CaseIterable, Sendable {
    case alignment
    case importance
    case urgency
    case leverage
    case dependency
    case effort
    case staleness

    public var title: String {
        switch self {
        case .alignment: return "Strategic alignment"
        case .importance: return "Importance"
        case .urgency: return "Urgency"
        case .leverage: return "Unlocks other work"
        case .dependency: return "Someone is waiting"
        case .effort: return "Effort"
        case .staleness: return "Keeps getting pushed"
        }
    }

    /// Short phrase used in the "why this matters" explanation row.
    public var reason: String {
        switch self {
        case .alignment: return "supports a priority project or goal"
        case .importance: return "the outcome matters"
        case .urgency: return "a deadline is close"
        case .leverage: return "it unblocks other work"
        case .dependency: return "someone else is waiting"
        case .effort: return "it is quick to finish"
        case .staleness: return "it has been postponed before"
        }
    }
}

/// Tunable weights for the deterministic engine.
///
/// Exposing these as data rather than constants is what lets a later
/// intelligence layer propose personalised weights without rewriting scoring,
/// and lets the user nudge the model in Settings.
public struct SignalWeights: Sendable, Equatable, Codable {
    public var alignment: Double
    public var importance: Double
    public var urgency: Double
    public var leverage: Double
    public var dependency: Double
    public var effort: Double
    public var staleness: Double

    /// Multiplier applied when prerequisites are unmet. A blocked task is not
    /// unimportant, it is simply not actionable today.
    public var blockedMultiplier: Double
    /// Half-life in days used to decay deadline urgency.
    public var urgencyHalfLifeDays: Double
    /// How much of urgency survives when importance is at rock bottom.
    ///
    /// This is the anti-"tyranny of the urgent" dial: at 0.4, a trivial task due
    /// today keeps only 40% of its urgency, so it cannot bulldoze genuinely
    /// consequential work.
    public var urgencyImportanceFloor: Double

    public init(
        alignment: Double = 0.28,
        importance: Double = 0.26,
        urgency: Double = 0.18,
        leverage: Double = 0.11,
        dependency: Double = 0.06,
        effort: Double = 0.04,
        staleness: Double = 0.07,
        blockedMultiplier: Double = 0.40,
        urgencyHalfLifeDays: Double = 6,
        urgencyImportanceFloor: Double = 0.40
    ) {
        self.alignment = alignment
        self.importance = importance
        self.urgency = urgency
        self.leverage = leverage
        self.dependency = dependency
        self.effort = effort
        self.staleness = staleness
        self.blockedMultiplier = blockedMultiplier
        self.urgencyHalfLifeDays = urgencyHalfLifeDays
        self.urgencyImportanceFloor = urgencyImportanceFloor
    }

    public static let `default` = SignalWeights()

    /// Weight for a single factor, so the engine can iterate rather than branch.
    public func weight(for factor: SignalFactor) -> Double {
        switch factor {
        case .alignment: return alignment
        case .importance: return importance
        case .urgency: return urgency
        case .leverage: return leverage
        case .dependency: return dependency
        case .effort: return effort
        case .staleness: return staleness
        }
    }

    public var totalWeight: Double {
        SignalFactor.allCases.reduce(0) { $0 + weight(for: $1) }
    }
}
