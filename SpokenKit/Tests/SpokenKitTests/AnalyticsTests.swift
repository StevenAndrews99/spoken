import Foundation
import Testing
@testable import SpokenKit

private let now = Date(timeIntervalSince1970: 1_770_000_000)
private func days(_ n: Double) -> Date { now.addingTimeInterval(n * 86_400) }
private let week = days(-7)..<days(1)

@Suite("Signal Ratio")
struct SignalRatioTests {
    let calculator = SignalRatioCalculator()

    @Test("Ratio is weighted by time, not by task count")
    func timeWeighted() {
        let work = [
            CompletedWork(completedAt: days(-1), band: .high, duration: 4 * 3600),
            CompletedWork(completedAt: days(-1), band: .noise, duration: 900),
            CompletedWork(completedAt: days(-2), band: .noise, duration: 900)
        ]
        let ratio = calculator.ratio(for: work, in: week)
        // Three tasks, two of them noise, but the meaningful one owned the day.
        #expect((ratio.value ?? 0) > 0.85)
        #expect(ratio.meaningfulCount == 1)
        #expect(ratio.totalCount == 3)
    }

    /// A restful week must not read as a failed one.
    @Test("Intentional time is excluded rather than counted as noise")
    func restIsNotNoise() {
        let working = [CompletedWork(completedAt: days(-1), band: .high, duration: 3600)]
        let withRest = working + [
            CompletedWork(completedAt: days(-2), band: .noise, duration: 6 * 3600, isIntentionalTime: true)
        ]

        let a = calculator.ratio(for: working, in: week)
        let b = calculator.ratio(for: withRest, in: week)

        #expect(a.value == b.value)
        #expect(b.intentionalDuration == 6 * 3600)
    }

    @Test("Nothing tracked yields no ratio rather than zero")
    func emptyIsNil() {
        let ratio = calculator.ratio(for: [], in: week)
        #expect(ratio.value == nil)
        #expect(ratio.percentage == nil)
        #expect(ratio.summary == "Nothing tracked yet this week.")
    }

    @Test("Work outside the period is ignored")
    func rangeIsRespected() {
        let work = [
            CompletedWork(completedAt: days(-30), band: .high, duration: 3600),
            CompletedWork(completedAt: days(-1), band: .noise, duration: 3600)
        ]
        let ratio = calculator.ratio(for: work, in: week)
        #expect(ratio.value == 0)
        #expect(ratio.totalCount == 1)
    }

    @Test("Count basis is available when durations are meaningless")
    func countBasis() {
        let work = [
            CompletedWork(completedAt: days(-1), band: .high, duration: 4 * 3600),
            CompletedWork(completedAt: days(-1), band: .noise, duration: 900)
        ]
        let ratio = SignalRatioCalculator(basis: .count).ratio(for: work, in: week)
        #expect(ratio.value == 0.5)
    }

    @Test("Trend averages only the periods that have data")
    func trendIgnoresEmptyPeriods() {
        let full = SignalRatio(value: 0.8, meaningfulDuration: 0, totalDuration: 0, intentionalDuration: 0, meaningfulCount: 0, totalCount: 0)
        let half = SignalRatio(value: 0.4, meaningfulDuration: 0, totalDuration: 0, intentionalDuration: 0, meaningfulCount: 0, totalCount: 0)
        let trend = SignalRatioTrend(current: full, previous: half, recent: [full, half, .empty])

        #expect(trend.average == 0.6)
        #expect(trend.change == 0.4)
    }
}

@Suite("Personal Wheel")
struct PersonalWheelTests {
    let builder = PersonalWheelBuilder()
    let professional = UUID()
    let family = UUID()
    let physical = UUID()

    private var intentions: [WheelIntention] {
        [
            WheelIntention(id: professional, name: "Professional", kind: .area, weight: 50),
            WheelIntention(id: family, name: "Family", kind: .role, weight: 30),
            WheelIntention(id: physical, name: "Physical", kind: .area, weight: 20)
        ]
    }

    @Test("Intended weights are normalised, so they need not add to 100")
    func weightsAreNormalised() {
        let wheel = builder.build(
            intentions: [
                WheelIntention(id: professional, name: "Professional", kind: .area, weight: 3),
                WheelIntention(id: family, name: "Family", kind: .role, weight: 1)
            ],
            allocations: []
        )
        #expect(wheel.spokes[0].intendedShare == 0.75)
        #expect(wheel.spokes[1].intendedShare == 0.25)
    }

    @Test("A week matching its intention scores near perfect alignment")
    func matchingWeekAligns() {
        let wheel = builder.build(intentions: intentions, allocations: [
            EffortAllocation(spokeID: professional, duration: 5 * 3600),
            EffortAllocation(spokeID: family, duration: 3 * 3600),
            EffortAllocation(spokeID: physical, duration: 2 * 3600)
        ])
        #expect(wheel.alignmentScore > 99)
        #expect(wheel.spokes.allSatisfy { $0.status == .onTrack })
    }

    @Test("A lopsided week is flagged, and names what was neglected")
    func lopsidedWeekIsFlagged() {
        let wheel = builder.build(intentions: intentions, allocations: [
            EffortAllocation(spokeID: professional, duration: 20 * 3600),
            EffortAllocation(spokeID: family, duration: 1 * 3600)
        ])
        #expect(wheel.alignmentScore < 70)
        #expect(wheel.mostNeglected?.id == family)
    }

    @Test("Small intentions get proportional tolerance")
    func toleranceIsProportional() {
        let wheel = builder.build(
            intentions: [
                WheelIntention(id: professional, name: "Professional", kind: .area, weight: 95),
                WheelIntention(id: physical, name: "Physical", kind: .area, weight: 5)
            ],
            allocations: [
                EffortAllocation(spokeID: professional, duration: 95 * 60),
                EffortAllocation(spokeID: physical, duration: 5 * 60)
            ]
        )
        #expect(wheel.spokes.allSatisfy { $0.status == .onTrack })
    }

    @Test("A wheel with no tracked effort reports no data rather than zeros")
    func emptyWheel() {
        let wheel = builder.build(intentions: intentions, allocations: [])
        #expect(!wheel.hasData)
        #expect(wheel.alignmentScore == 0)
        #expect(wheel.mostNeglected == nil)
    }

    @Test("Effort on untracked spokes still counts toward the total")
    func untrackedEffortDilutes() {
        let other = UUID()
        let wheel = builder.build(intentions: intentions, allocations: [
            EffortAllocation(spokeID: professional, duration: 5 * 3600),
            EffortAllocation(spokeID: other, duration: 5 * 3600)
        ])
        #expect(wheel.spokes[0].actualShare == 0.5)
        #expect(wheel.trackedEffort == 10 * 3600)
    }
}

@Suite("Today's Signal")
struct TodaysSignalTests {
    let selector = TodaysSignalSelector()
    let engine = SignalEngine()

    private func candidate(
        score: Double,
        project: UUID? = nil,
        minutes: Double = 30,
        dueToday: Bool = false,
        blocked: Bool = false,
        band: SignalBand? = nil
    ) -> SignalCandidate {
        SignalCandidate(
            id: UUID(),
            signal: SignalScore(score: score, band: band ?? SignalBand.band(forScore: score)),
            estimatedDuration: minutes * 60,
            projectID: project,
            isDueTodayOrOverdue: dueToday,
            isBlocked: blocked
        )
    }

    @Test("Picks the strongest work, three to five items")
    func picksTheStrongest() {
        let candidates = (1...20).map { candidate(score: Double($0) * 4) }
        let result = selector.select(from: candidates)
        #expect(result.picks.count == 5)
        #expect(result.picks[0].signal.score == 80)
    }

    @Test("Does not fill the whole list from one project")
    func spreadsAcrossProjects() {
        let hot = UUID()
        let other = UUID()
        var candidates = (0..<6).map { _ in candidate(score: 85, project: hot) }
        candidates.append(candidate(score: 70, project: other))

        let result = selector.select(from: candidates)
        let fromOther = result.picks.filter { $0.projectID == other }
        #expect(!fromOther.isEmpty)
    }

    @Test("Stops adding work once the day is full")
    func respectsCapacity() {
        let candidates = (0..<10).map { _ in candidate(score: 70, minutes: 60) }
        let result = selector.select(from: candidates, availableDuration: 4 * 3600)

        #expect(result.picks.count == 4)
        #expect(!result.isOverCapacity)
    }

    /// The floor of three wins over capacity, but the overflow is reported
    /// rather than quietly hidden — the day really is too full.
    @Test("A day that cannot hold even three items says so")
    func minimumIsAFloorAndOverflowIsReported() {
        let candidates = (0..<10).map { _ in candidate(score: 70, minutes: 90) }
        let result = selector.select(from: candidates, availableDuration: 2 * 3600)

        #expect(result.picks.count == selector.minimumPicks)
        #expect(result.isOverCapacity)
    }

    @Test("Work already due today still makes the list")
    func dueWorkIsNotHidden() {
        var candidates = (0..<8).map { _ in candidate(score: 75, minutes: 120) }
        let commitment = candidate(score: 45, minutes: 60, dueToday: true)
        candidates.append(commitment)

        let result = selector.select(from: candidates, availableDuration: 2 * 3600)
        #expect(result.picks.contains { $0.id == commitment.id })
    }

    @Test("Blocked and parked work is never proposed")
    func blockedWorkExcluded() {
        let candidates = [
            candidate(score: 95, blocked: true),
            candidate(score: 90, band: .someday),
            candidate(score: 50)
        ]
        let result = selector.select(from: candidates)
        #expect(result.picks.count == 1)
        #expect(result.picks[0].signal.score == 50)
    }

    @Test("Nothing to do is handled cleanly")
    func emptyInput() {
        let result = selector.select(from: [])
        #expect(result.picks.isEmpty)
        #expect(result.totalEstimatedDuration == 0)
        #expect(!result.isOverCapacity)
    }

    @Test("Fewer candidates than the minimum is fine")
    func belowMinimum() {
        let result = selector.select(from: [candidate(score: 60)], availableDuration: 60)
        #expect(result.picks.count == 1)
    }
}
