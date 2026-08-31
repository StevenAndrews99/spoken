import Foundation

/// What the user just did that deserves recognition.
///
/// Note what is absent: there is no award for *creating* anything. Rewarding
/// capture would turn the app into a machine for manufacturing busywork.
public enum XPAward: Sendable, Equatable {
    case taskCompleted(TaskCompletion)
    case milestoneReached(importance: Priority)
    case goalCompleted(importance: Priority)
    case habitCompleted(streakLength: Int)
    case dailyPlanCompleted
    case weeklyPlanCompleted
    case weeklyReviewCompleted
    case focusSession(minutes: Double)
}

public struct TaskCompletion: Sendable, Equatable {
    public var signalScore: Double
    public var estimatedDuration: TimeInterval?
    public var goalPriority: Priority?
    /// Finished on the day it was planned for.
    public var completedAsPlanned: Bool
    public var postponementCount: Int

    public init(
        signalScore: Double,
        estimatedDuration: TimeInterval? = nil,
        goalPriority: Priority? = nil,
        completedAsPlanned: Bool = false,
        postponementCount: Int = 0
    ) {
        self.signalScore = signalScore
        self.estimatedDuration = estimatedDuration
        self.goalPriority = goalPriority
        self.completedAsPlanned = completedAsPlanned
        self.postponementCount = postponementCount
    }
}

/// Converts meaningful progress into experience points.
///
/// Shape of the task award, per the product brief:
/// `XP = base × signal weight × difficulty × goal importance × completion factor`
public struct ExperienceCalculator: Sendable {
    public var taskBase: Double

    public init(taskBase: Double = 10) {
        self.taskBase = taskBase
    }

    public func experience(for award: XPAward) -> Int {
        switch award {
        case .taskCompleted(let completion):
            let value = taskBase
                * signalWeight(completion.signalScore)
                * difficulty(completion.estimatedDuration)
                * goalImportance(completion.goalPriority)
                * completionFactor(completion)
            return Int(max(1, value.rounded()))

        case .milestoneReached(let importance):
            return Int((80 + 120 * importance.normalized).rounded())

        case .goalCompleted(let importance):
            return Int((250 + 350 * importance.normalized).rounded())

        case .habitCompleted(let streakLength):
            // Consistency is worth something, but it plateaus quickly so that
            // long streaks do not dwarf real progress.
            return Int((8 + 12 * Scoring.diminishing(count: streakLength, scale: 10)).rounded())

        case .dailyPlanCompleted:
            return 25

        case .weeklyPlanCompleted:
            return 80

        case .weeklyReviewCompleted:
            return 120

        case .focusSession(let minutes):
            return Int(min(60, max(0, minutes) / 25 * 12).rounded())
        }
    }

    /// High-signal work pays far more than noise, which is the entire point.
    private func signalWeight(_ score: Double) -> Double {
        0.3 + 1.7 * Scoring.unit(score / 100)
    }

    private func difficulty(_ duration: TimeInterval?) -> Double {
        guard let duration, duration > 0 else { return 1.0 }
        switch duration / 60 {
        case ..<15: return 0.7
        case ..<30: return 0.9
        case ..<60: return 1.0
        case ..<120: return 1.3
        default: return 1.6
        }
    }

    private func goalImportance(_ priority: Priority?) -> Double {
        guard let priority else { return 1.0 }
        return 1.0 + 0.5 * priority.normalized
    }

    /// Bonus for doing what you said you would. The penalty for a much-delayed
    /// task is small on purpose — finishing it is still a good day.
    private func completionFactor(_ completion: TaskCompletion) -> Double {
        if completion.completedAsPlanned { return 1.15 }
        if completion.postponementCount >= 3 { return 0.9 }
        return 1.0
    }
}

/// Level thresholds. Total XP required to reach level *l* is `50·l·(l+1)`,
/// which gives 100, 300, 600, 1000, 1500 … — quick early wins, then a curve
/// that keeps its meaning over a year of use.
public enum LevelCurve {
    public static func totalExperience(forLevel level: Int) -> Int {
        guard level > 0 else { return 0 }
        return 50 * level * (level + 1)
    }

    public static func level(forTotalExperience xp: Int) -> Int {
        guard xp > 0 else { return 0 }
        let value = (-50 + (2500 + 200 * Double(xp)).squareRoot()) / 100
        return max(0, Int(value.rounded(.down)))
    }
}

public struct ExperienceProfile: Sendable, Equatable, Codable {
    public var totalExperience: Int

    public init(totalExperience: Int) {
        self.totalExperience = max(0, totalExperience)
    }

    public var level: Int { LevelCurve.level(forTotalExperience: totalExperience) }

    public var experienceAtLevelStart: Int { LevelCurve.totalExperience(forLevel: level) }

    public var experienceForNextLevel: Int { LevelCurve.totalExperience(forLevel: level + 1) }

    public var experienceIntoLevel: Int { totalExperience - experienceAtLevelStart }

    public var experienceRemaining: Int { max(0, experienceForNextLevel - totalExperience) }

    /// 0...1 through the current level.
    public var levelProgress: Double {
        let span = experienceForNextLevel - experienceAtLevelStart
        guard span > 0 else { return 0 }
        return Scoring.unit(Double(experienceIntoLevel) / Double(span))
    }

    public mutating func award(_ xp: Int) -> Bool {
        let before = level
        totalExperience = max(0, totalExperience + xp)
        return level > before
    }
}
