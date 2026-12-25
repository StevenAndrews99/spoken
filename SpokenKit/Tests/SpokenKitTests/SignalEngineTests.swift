import Foundation
import Testing
@testable import SpokenKit

private let now = Date(timeIntervalSince1970: 1_770_000_000)
private func days(_ n: Double) -> Date { now.addingTimeInterval(n * 86_400) }

@Suite("Signal Engine")
struct SignalEngineTests {
    let engine = SignalEngine()

    /// The product's headline rule: urgency alone must not win.
    @Test("A trivial task due today does not outrank important strategic work")
    func urgencyDoesNotBeatImportance() {
        let trivialButDueToday = SignalInput(
            importance: .low,
            dueDate: now,
            estimatedDuration: 15 * 60
        )
        let importantStrategic = SignalInput(
            importance: .critical,
            dueDate: days(21),
            estimatedDuration: 90 * 60,
            unlocksCount: 2,
            project: ProjectSignalContext(priority: .critical),
            goal: GoalSignalContext(priority: .high)
        )

        let trivial = engine.score(trivialButDueToday, now: now)
        let strategic = engine.score(importantStrategic, now: now)

        #expect(strategic.score > trivial.score)
        #expect(strategic.band >= .high)
        #expect(trivial.band <= .low)
    }

    @Test("Scores stay inside 0...100")
    func scoresAreBounded() {
        let maximal = SignalInput(
            importance: .critical,
            dueDate: days(-5),
            estimatedDuration: 5 * 60,
            unlocksCount: 20,
            othersAreWaiting: true,
            postponementCount: 12,
            project: ProjectSignalContext(priority: .critical, targetDate: days(1)),
            goal: GoalSignalContext(priority: .critical, targetDate: days(1), progress: 0.9)
        )
        let minimal = SignalInput(importance: .someday, estimatedDuration: 8 * 3600)

        #expect(engine.score(maximal, now: now).score <= 100)
        #expect(engine.score(minimal, now: now).score >= 0)
        #expect(engine.score(maximal, now: now).band == .critical)
    }

    @Test("Raising importance never lowers the score")
    func importanceIsMonotonic() {
        var previous = -1.0
        for priority in Priority.allCases {
            let input = SignalInput(importance: priority, dueDate: days(3))
            let score = engine.score(input, now: now).score
            #expect(score >= previous)
            previous = score
        }
    }

    @Test("Closer deadlines score higher, all else equal")
    func urgencyIsMonotonic() {
        let offsets: [Double] = [60, 30, 14, 7, 3, 1, 0, -2]
        var previous = -1.0
        for offset in offsets {
            let input = SignalInput(importance: .high, dueDate: days(offset))
            let score = engine.score(input, now: now).score
            #expect(score >= previous)
            previous = score
        }
    }

    @Test("Blocked work is damped but not erased")
    func blockedWorkIsDamped() {
        let base = SignalInput(
            importance: .critical,
            dueDate: days(2),
            project: ProjectSignalContext(priority: .critical)
        )
        var blocked = base
        blocked.isBlocked = true

        let open = engine.score(base, now: now)
        let held = engine.score(blocked, now: now)

        #expect(held.score < open.score)
        #expect(held.score > 0)
        #expect(held.isBlocked)
        #expect(held.explanation == "Waiting on something else first.")
    }

    @Test("Work that unblocks other work scores higher")
    func leverageCounts() {
        let alone = SignalInput(importance: .normal, dueDate: days(10))
        var unlocks = alone
        unlocks.unlocksCount = 3

        #expect(engine.score(unlocks, now: now).score > engine.score(alone, now: now).score)
    }

    @Test("Repeatedly postponed work resurfaces")
    func stalenessResurfaces() {
        let fresh = SignalInput(importance: .high, dueDate: days(5))
        var stale = fresh
        stale.postponementCount = 4

        #expect(engine.score(stale, now: now).score > engine.score(fresh, now: now).score)
    }

    @Test("Unlinked work sits at a neutral baseline, not at the bottom")
    func unlinkedWorkIsNotPunished() {
        let unlinked = SignalInput(importance: .high, dueDate: days(2))
        #expect(engine.score(unlinked, now: now).band >= .signal)
    }

    @Test("A user override wins and is reported as an override")
    func manualOverrideWins() {
        var input = SignalInput(
            importance: .critical,
            dueDate: days(-1),
            project: ProjectSignalContext(priority: .critical)
        )
        input.manualBand = .low

        let result = engine.score(input, now: now)
        #expect(result.band == .low)
        #expect(result.isOverridden)
        #expect(SignalBand.low.scoreRange.contains(result.score))
        #expect(result.explanation == "You set this one yourself.")
    }

    @Test("Someday work is always presented as Someday")
    func somedayIsSticky() {
        var input = SignalInput(importance: .critical, dueDate: days(1))
        input.isSomeday = true

        let result = engine.score(input, now: now)
        #expect(result.band == .someday)
        #expect(result.score <= 25)
    }

    @Test("A soft deadline presses less than a hard one")
    func softDeadlinesPressLess() {
        let hard = SignalInput(importance: .high, dueDate: days(1), isHardDeadline: true)
        var soft = hard
        soft.isHardDeadline = false

        #expect(engine.score(soft, now: now).score < engine.score(hard, now: now).score)
    }

    @Test("An imminent project deadline lifts its undated tasks")
    func projectDeadlineIsInherited() {
        let noProjectDate = SignalInput(
            importance: .high,
            project: ProjectSignalContext(priority: .high)
        )
        let projectDueSoon = SignalInput(
            importance: .high,
            project: ProjectSignalContext(priority: .high, targetDate: days(2))
        )

        #expect(engine.score(projectDueSoon, now: now).score > engine.score(noProjectDate, now: now).score)
    }

    @Test("Every score explains itself")
    func scoresExplainThemselves() {
        let input = SignalInput(
            importance: .critical,
            dueDate: days(1),
            unlocksCount: 2,
            project: ProjectSignalContext(priority: .critical)
        )
        let result = engine.score(input, now: now)

        #expect(result.contributions.count == SignalFactor.allCases.count)
        #expect(!result.topDrivers().isEmpty)
        #expect(result.explanation.hasPrefix("Because "))
    }

    @Test("Band boundaries map to the documented thresholds")
    func bandBoundaries() {
        #expect(SignalBand.band(forScore: 100) == .critical)
        #expect(SignalBand.band(forScore: 80) == .critical)
        #expect(SignalBand.band(forScore: 79.9) == .high)
        #expect(SignalBand.band(forScore: 62) == .high)
        #expect(SignalBand.band(forScore: 61.9) == .signal)
        #expect(SignalBand.band(forScore: 42) == .signal)
        #expect(SignalBand.band(forScore: 41.9) == .low)
        #expect(SignalBand.band(forScore: 25) == .low)
        #expect(SignalBand.band(forScore: 24.9) == .noise)
        #expect(SignalBand.band(forScore: 0) == .noise)
    }

    @Test("Scoring is deterministic")
    func deterministic() {
        let input = SignalInput(
            importance: .high,
            dueDate: days(4),
            unlocksCount: 1,
            project: ProjectSignalContext(priority: .high)
        )
        #expect(engine.score(input, now: now) == engine.score(input, now: now))
    }
}
