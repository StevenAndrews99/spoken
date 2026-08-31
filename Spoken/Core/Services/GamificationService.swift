import Foundation
import SwiftData
import SpokenKit

/// The result of awarding experience, so the UI knows whether to celebrate.
struct ExperienceAward: Equatable {
    var amount: Int
    var didLevelUp: Bool
    var newLevel: Int
    var unlocked: [String]
}

/// Experience, levels, streaks and achievements.
///
/// Rewards attach to meaningful progress only. Nothing here pays out for
/// creating a task, because an app that rewards capture teaches people to
/// manufacture busywork.
@MainActor
struct GamificationService {
    let context: ModelContext
    var calculator = ExperienceCalculator()
    var calendar: Calendar

    init(context: ModelContext, calendar: Calendar = .current) {
        self.context = context
        self.calendar = calendar
    }

    // MARK: - Profile

    func profile() -> GamificationProfile {
        let descriptor = FetchDescriptor<GamificationProfile>()
        if let existing = try? context.fetch(descriptor).first {
            return existing
        }
        let created = GamificationProfile()
        context.insert(created)
        return created
    }

    // MARK: - Awards

    @discardableResult
    func award(_ xp: XPAward, at date: Date = Date()) -> ExperienceAward {
        let profile = profile()
        let amount = calculator.experience(for: xp)

        var experience = profile.experience
        let didLevelUp = experience.award(amount)
        profile.experience = experience
        profile.updatedAt = date

        let unlocked = checkAchievements(profile: profile, at: date)

        return ExperienceAward(
            amount: amount,
            didLevelUp: didLevelUp,
            newLevel: experience.level,
            unlocked: unlocked
        )
    }

    /// Experience a task would be worth, for showing before it is completed.
    func previewExperience(for task: TaskItem) -> Int {
        calculator.experience(for: .taskCompleted(completion(for: task)))
    }

    func completion(for task: TaskItem, at date: Date = Date()) -> TaskCompletion {
        let asPlanned = task.plannedForDate.map { calendar.isDate($0, inSameDayAs: date) } ?? false
        return TaskCompletion(
            signalScore: task.signalScore,
            estimatedDuration: task.estimatedDuration,
            goalPriority: task.goal?.priority,
            completedAsPlanned: asPlanned,
            postponementCount: task.postponementCount
        )
    }

    // MARK: - Streaks

    /// Rebuilds the streak from the activity trail.
    ///
    /// A day counts when meaningful work was completed. A day deliberately set
    /// aside for rest protects the run without extending it — taking Sunday off
    /// must never cost the user their streak.
    @discardableResult
    func refreshStreak(now: Date = Date(), lookbackDays: Int = 120) -> Streak {
        let profile = profile()
        let cutoff = calendar.date(byAdding: .day, value: -lookbackDays, to: now) ?? now
        let records = ActivityLog(context: context).records(since: cutoff)

        var progressDays: Set<Date> = []
        var restDays: Set<Date> = []

        for record in records {
            let day = calendar.startOfDay(for: record.occurredAt)
            if record.isIntentionalTime {
                restDays.insert(day)
                continue
            }
            switch record.kind {
            case .taskCompleted where record.signalBand.isMeaningful,
                 .milestoneReached, .goalCompleted, .habitCompleted,
                 .weeklyReviewCompleted, .weeklyPlanCompleted, .focusSessionCompleted:
                progressDays.insert(day)
            default:
                break
            }
        }

        // Days the user explicitly marked as rest also protect the run.
        let planDescriptor = FetchDescriptor<DailyPlan>(
            predicate: #Predicate { $0.date >= cutoff && $0.isIntentionalRestDay }
        )
        for plan in (try? context.fetch(planDescriptor)) ?? [] {
            restDays.insert(calendar.startOfDay(for: plan.date))
        }

        let days = progressDays.union(restDays).map { day in
            DayRecord(
                date: day,
                hadMeaningfulProgress: progressDays.contains(day),
                wasIntentionalTime: restDays.contains(day)
            )
        }

        let streak = StreakCalculator().streak(from: days, asOf: now, calendar: calendar)
        profile.currentStreak = streak.current
        profile.bestStreak = max(profile.bestStreak, streak.best)
        profile.protectedStreakDays = streak.protectedDays
        profile.lastMeaningfulDay = progressDays.max()
        return streak
    }

    // MARK: - Achievements

    /// Unlocks anything newly earned and returns the titles, for the UI to
    /// celebrate once.
    private func checkAchievements(profile: GamificationProfile, at date: Date) -> [String] {
        var unlocked: [String] = []
        let existing = Set(profile.achievements.map(\.key))

        for candidate in AchievementCatalog.all where !existing.contains(candidate.key) {
            guard candidate.isEarned(profile) else { continue }
            let achievement = Achievement(
                key: candidate.key,
                title: candidate.title,
                detail: candidate.detail,
                symbolName: candidate.symbolName
            )
            achievement.unlockedAt = date
            achievement.profile = profile
            profile.achievements.append(achievement)
            unlocked.append(candidate.title)
        }
        return unlocked
    }
}

/// The things worth marking. Deliberately about consistency and depth rather
/// than volume — there is no badge for having created a hundred tasks.
struct AchievementDefinition {
    var key: String
    var title: String
    var detail: String
    var symbolName: String
    var isEarned: @MainActor (GamificationProfile) -> Bool
}

enum AchievementCatalog {
    @MainActor
    static let all: [AchievementDefinition] = [
        AchievementDefinition(
            key: "level.5",
            title: "Finding your rhythm",
            detail: "Reached level 5.",
            symbolName: "figure.walk"
        ) { $0.level >= 5 },

        AchievementDefinition(
            key: "level.10",
            title: "Hitting your stride",
            detail: "Reached level 10.",
            symbolName: "figure.run"
        ) { $0.level >= 10 },

        AchievementDefinition(
            key: "streak.7",
            title: "A full week",
            detail: "Seven days of meaningful progress.",
            symbolName: "flame"
        ) { $0.currentStreak >= 7 },

        AchievementDefinition(
            key: "streak.30",
            title: "A steady month",
            detail: "Thirty days of meaningful progress.",
            symbolName: "flame.fill"
        ) { $0.bestStreak >= 30 }
    ]
}
