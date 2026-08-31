import Foundation
import Testing
@testable import SpokenKit

@Suite("Experience and levels")
struct ExperienceTests {
    let calculator = ExperienceCalculator()

    @Test("High-signal work pays far better than noise")
    func signalPaysMore() {
        let noise = calculator.experience(for: .taskCompleted(
            TaskCompletion(signalScore: 10, estimatedDuration: 20 * 60)
        ))
        let signal = calculator.experience(for: .taskCompleted(
            TaskCompletion(signalScore: 90, estimatedDuration: 20 * 60)
        ))
        #expect(signal > noise * 2)
    }

    @Test("Clearing many trivial tasks does not beat one major milestone")
    func milestonesPayMore() {
        let trivial = calculator.experience(for: .taskCompleted(
            TaskCompletion(signalScore: 15, estimatedDuration: 10 * 60)
        ))
        let milestone = calculator.experience(for: .milestoneReached(importance: .high))
        #expect(milestone > trivial * 10)
    }

    @Test("Planning and reviewing are rewarded")
    func planningIsRewarded() {
        #expect(calculator.experience(for: .weeklyReviewCompleted) > 0)
        #expect(calculator.experience(for: .weeklyPlanCompleted) > 0)
        #expect(calculator.experience(for: .dailyPlanCompleted) > 0)
    }

    @Test("Doing it on the day you planned earns a bonus")
    func onPlanBonus() {
        let base = TaskCompletion(signalScore: 70, estimatedDuration: 45 * 60)
        var planned = base
        planned.completedAsPlanned = true

        #expect(calculator.experience(for: .taskCompleted(planned))
            > calculator.experience(for: .taskCompleted(base)))
    }

    @Test("A long-delayed task still pays out")
    func delayedWorkStillPays() {
        var delayed = TaskCompletion(signalScore: 70, estimatedDuration: 45 * 60)
        delayed.postponementCount = 6
        #expect(calculator.experience(for: .taskCompleted(delayed)) > 0)
    }

    @Test("Every award is worth at least one point")
    func neverZero() {
        let award = calculator.experience(for: .taskCompleted(
            TaskCompletion(signalScore: 0, estimatedDuration: 60)
        ))
        #expect(award >= 1)
    }

    @Test("Levels and their thresholds agree in both directions")
    func levelCurveRoundTrips() {
        for level in 0...40 {
            let threshold = LevelCurve.totalExperience(forLevel: level)
            #expect(LevelCurve.level(forTotalExperience: threshold) == level)
            if level > 0 {
                #expect(LevelCurve.level(forTotalExperience: threshold - 1) == level - 1)
            }
        }
    }

    @Test("Profile reports progress through the current level")
    func profileProgress() {
        var profile = ExperienceProfile(totalExperience: 0)
        #expect(profile.level == 0)
        #expect(profile.experienceForNextLevel == 100)

        let levelledUp = profile.award(150)
        #expect(levelledUp)
        #expect(profile.level == 1)
        #expect(profile.experienceIntoLevel == 50)
        #expect(profile.levelProgress > 0 && profile.levelProgress < 1)

        let stillLevelOne = profile.award(10)
        #expect(!stillLevelOne)
    }
}

@Suite("Streaks")
struct StreakTests {
    let calculator = StreakCalculator()
    var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
        return calendar
    }
    let today = Date(timeIntervalSince1970: 1_770_000_000)

    private func day(_ offset: Int) -> Date {
        today.addingTimeInterval(Double(offset) * 86_400)
    }

    @Test("Consecutive productive days build a streak")
    func consecutiveDays() {
        let records = (0...4).map { DayRecord(date: day(-$0), hadMeaningfulProgress: true) }
        let streak = calculator.streak(from: records, asOf: today, calendar: calendar)
        #expect(streak.current == 5)
    }

    /// Rest must never cost the user their run.
    @Test("A deliberate rest day protects the streak instead of breaking it")
    func restProtectsStreak() {
        let records = [
            DayRecord(date: day(0), hadMeaningfulProgress: true),
            DayRecord(date: day(-1), hadMeaningfulProgress: false, wasIntentionalTime: true),
            DayRecord(date: day(-2), hadMeaningfulProgress: true),
            DayRecord(date: day(-3), hadMeaningfulProgress: true)
        ]
        let streak = calculator.streak(from: records, asOf: today, calendar: calendar)
        #expect(streak.current == 3)
        #expect(streak.protectedDays == 1)
    }

    @Test("An empty day breaks the streak")
    func emptyDayBreaksStreak() {
        let records = [
            DayRecord(date: day(0), hadMeaningfulProgress: true),
            DayRecord(date: day(-1), hadMeaningfulProgress: false),
            DayRecord(date: day(-2), hadMeaningfulProgress: true)
        ]
        #expect(calculator.streak(from: records, asOf: today, calendar: calendar).current == 1)
    }

    @Test("A day still in progress does not break anything")
    func todayIsForgiving() {
        let records = [
            DayRecord(date: day(-1), hadMeaningfulProgress: true),
            DayRecord(date: day(-2), hadMeaningfulProgress: true)
        ]
        #expect(calculator.streak(from: records, asOf: today, calendar: calendar).current == 2)
    }

    @Test("No history is not a streak")
    func emptyHistory() {
        #expect(calculator.streak(from: [], asOf: today, calendar: calendar) == .none)
    }

    @Test("Best streak remembers a longer past run")
    func bestIsRemembered() {
        var records = (10...16).map { DayRecord(date: day(-$0), hadMeaningfulProgress: true) }
        records.append(DayRecord(date: day(-9), hadMeaningfulProgress: false))
        records.append(DayRecord(date: day(0), hadMeaningfulProgress: true))

        let streak = calculator.streak(from: records, asOf: today, calendar: calendar)
        #expect(streak.current == 1)
        #expect(streak.best == 7)
    }
}
