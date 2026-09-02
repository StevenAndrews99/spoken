import Foundation
import Testing
@testable import SpokenKit

private let now = Date(timeIntervalSince1970: 1_770_000_000)
private func days(_ n: Double) -> Date { now.addingTimeInterval(n * 86_400) }

@Suite("Momentum Engine")
struct MomentumEngineTests {
    let engine = MomentumEngine()

    /// The rule that stops momentum from being a task counter.
    @Test("Fifteen trivial completions do not outweigh one milestone")
    func milestonesOutweighChores() {
        let chores = MomentumInput(events: (0..<15).map { index in
            MomentumEvent(date: days(-Double(index) * 0.01), kind: .taskCompleted(signalScore: 20))
        })
        let milestone = MomentumInput(events: [
            MomentumEvent(date: now, kind: .milestoneReached(importance: .normal))
        ])

        #expect(engine.evaluate(milestone, now: now).score > engine.evaluate(chores, now: now).score)
    }

    @Test("High-signal completions move momentum more than low-signal ones")
    func signalWeightMatters() {
        let low = MomentumInput(events: (0..<5).map {
            MomentumEvent(date: days(-Double($0)), kind: .taskCompleted(signalScore: 15))
        })
        let high = MomentumInput(events: (0..<5).map {
            MomentumEvent(date: days(-Double($0)), kind: .taskCompleted(signalScore: 90))
        })

        #expect(engine.evaluate(high, now: now).score > engine.evaluate(low, now: now).score)
    }

    @Test("No activity at all reads as dormant")
    func emptyIsDormant() {
        let result = engine.evaluate(MomentumInput(events: []), now: now)
        #expect(result.state == .dormant)
        #expect(result.score == 0)
        #expect(result.daysSinceLastActivity == nil)
    }

    @Test("Old activity and nothing since reads as dormant")
    func staleIsDormant() {
        let input = MomentumInput(events: [
            MomentumEvent(date: days(-40), kind: .milestoneReached(importance: .critical))
        ])
        let result = engine.evaluate(input, now: now)
        #expect(result.state == .dormant)
        #expect(result.daysSinceLastActivity == 40)
    }

    @Test("A quiet week after a busy one reads as stalling")
    func decliningReadsAsStalling() {
        var events: [MomentumEvent] = (0..<8).map {
            MomentumEvent(date: days(-16 - Double($0)), kind: .taskCompleted(signalScore: 80))
        }
        events.append(MomentumEvent(date: days(-3), kind: .taskCompleted(signalScore: 20)))

        let result = engine.evaluate(MomentumInput(events: events), now: now)
        #expect(result.state == .stalling)
        #expect(result.trend < 0)
    }

    @Test("Building activity reads as accelerating")
    func risingReadsAsAccelerating() {
        var events: [MomentumEvent] = [
            MomentumEvent(date: days(-20), kind: .taskCompleted(signalScore: 30))
        ]
        events += (0..<6).map {
            MomentumEvent(date: days(-Double($0)), kind: .taskCompleted(signalScore: 85))
        }
        events.append(MomentumEvent(date: days(-1), kind: .milestoneReached(importance: .high)))

        let result = engine.evaluate(MomentumInput(events: events), now: now)
        #expect(result.state == .accelerating)
        #expect(result.trend > 0)
    }

    @Test("Recent work counts for more than old work")
    func recencyDecays() {
        let recent = MomentumInput(events: [
            MomentumEvent(date: days(-1), kind: .taskCompleted(signalScore: 80))
        ])
        let old = MomentumInput(events: [
            MomentumEvent(date: days(-12), kind: .taskCompleted(signalScore: 80))
        ])

        #expect(engine.evaluate(recent, now: now).score > engine.evaluate(old, now: now).score)
    }

    @Test("Untouched high-signal work drags momentum down")
    func stalledWorkPenalised() {
        let events = (0..<4).map {
            MomentumEvent(date: days(-Double($0)), kind: .taskCompleted(signalScore: 70))
        }
        let clean = engine.evaluate(MomentumInput(events: events), now: now)
        let stalled = engine.evaluate(
            MomentumInput(events: events, stalledTaskCount: 5),
            now: now
        )

        #expect(stalled.score < clean.score)
    }

    @Test("KPI movement counts as progress on its own")
    func kpiMovementCounts() {
        let input = MomentumInput(events: [
            MomentumEvent(date: days(-1), kind: .kpiProgressed(normalizedDelta: 0.5))
        ])
        #expect(engine.evaluate(input, now: now).score > 0)
    }

    @Test("Scores stay inside 0...100")
    func bounded() {
        let flood = MomentumInput(events: (0..<200).map {
            MomentumEvent(date: days(-Double($0) * 0.05), kind: .milestoneReached(importance: .critical))
        })
        let result = engine.evaluate(flood, now: now)
        #expect(result.score <= 100)
        #expect(result.score >= 0)
    }
}
