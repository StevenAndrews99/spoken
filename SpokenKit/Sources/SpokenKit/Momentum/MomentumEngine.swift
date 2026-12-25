import Foundation

/// Turns project activity into a momentum reading.
///
/// The rule that shapes the whole design: momentum measures *progress*, not
/// activity. Fifteen small completions must not out-score one real milestone,
/// so raw energy is compressed through a saturating curve and milestones carry
/// far more energy than chores.
public struct MomentumEngine: Sendable {
    /// Energy at which a project reads as roughly half its maximum momentum.
    public var midpoint: Double
    /// Half-life, in days, applied to every event's energy.
    public var halfLifeDays: Double

    public init(midpoint: Double = 6.0, halfLifeDays: Double = 7.0) {
        self.midpoint = midpoint
        self.halfLifeDays = halfLifeDays
    }

    public func evaluate(_ input: MomentumInput, now: Date = Date()) -> MomentumResult {
        let window = Double(max(1, input.windowDays))
        let windowStart = now.addingTimeInterval(-window * 86_400)
        let previousStart = now.addingTimeInterval(-2 * window * 86_400)

        let current = energy(in: input.events, from: windowStart, to: now, reference: now)
        // The previous window is decayed relative to its own end so the two
        // numbers are measured on the same scale and the trend is meaningful.
        let previous = energy(
            in: input.events,
            from: previousStart,
            to: windowStart,
            reference: windowStart
        )

        var score = 100 * Scoring.saturate(current, midpoint: midpoint)
        // Open high-signal work that nobody is touching drags the reading down.
        score *= 1 - 0.03 * Double(min(input.stalledTaskCount, 5))
        score = Scoring.clamp(score, 0...100).rounded(places: 1)

        let previousScore = (100 * Scoring.saturate(previous, midpoint: midpoint)).rounded(places: 1)

        let lastActivity = input.events.map(\.date).filter { $0 <= now }.max()
        let daysSince = lastActivity.map { Int(now.timeIntervalSince($0) / 86_400) }

        let state = state(
            score: score,
            previousScore: previousScore,
            daysSinceLastActivity: daysSince,
            windowDays: input.windowDays
        )

        return MomentumResult(
            score: score,
            previousScore: previousScore,
            state: state,
            daysSinceLastActivity: daysSince
        )
    }

    private func energy(in events: [MomentumEvent], from: Date, to: Date, reference: Date) -> Double {
        events.reduce(0) { total, event in
            guard event.date > from, event.date <= to else { return total }
            let ageDays = max(0, reference.timeIntervalSince(event.date) / 86_400)
            return total + event.energy * Scoring.decay(age: ageDays, halfLife: halfLifeDays)
        }
    }

    private func state(
        score: Double,
        previousScore: Double,
        daysSinceLastActivity: Int?,
        windowDays: Int
    ) -> MomentumState {
        // Dormant means nobody has touched this, not that the work was small.
        // A project worked on three days ago is stalling at worst.
        if daysSinceLastActivity == nil { return .dormant }
        if let days = daysSinceLastActivity, days >= windowDays { return .dormant }

        let delta = score - previousScore
        if score >= 30 && delta >= 8 { return .accelerating }
        if score < 20 || delta <= -15 { return .stalling }
        if score >= 45 { return .moving }
        return .steady
    }
}
