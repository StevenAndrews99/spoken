import Foundation

/// A task offered up as a candidate for today.
public struct SignalCandidate: Sendable, Equatable, Identifiable {
    public var id: UUID
    public var signal: SignalScore
    public var estimatedDuration: TimeInterval?
    public var projectID: UUID?
    /// Already blocked out on the calendar for today.
    public var isScheduledToday: Bool
    /// A hard commitment that lands today or has already slipped.
    public var isDueTodayOrOverdue: Bool
    public var isBlocked: Bool

    public init(
        id: UUID,
        signal: SignalScore,
        estimatedDuration: TimeInterval? = nil,
        projectID: UUID? = nil,
        isScheduledToday: Bool = false,
        isDueTodayOrOverdue: Bool = false,
        isBlocked: Bool = false
    ) {
        self.id = id
        self.signal = signal
        self.estimatedDuration = estimatedDuration
        self.projectID = projectID
        self.isScheduledToday = isScheduledToday
        self.isDueTodayOrOverdue = isDueTodayOrOverdue
        self.isBlocked = isBlocked
    }

    /// Default assumption when the user has not estimated a task.
    static let assumedDuration: TimeInterval = 30 * 60

    var duration: TimeInterval { estimatedDuration ?? Self.assumedDuration }
}

public struct TodaysSignal: Sendable, Equatable {
    public var picks: [SignalCandidate]
    /// Everything that qualified but did not make the shortlist.
    public var alsoConsidered: [SignalCandidate]
    public var totalEstimatedDuration: TimeInterval
    /// Time the user actually has, if known.
    public var availableDuration: TimeInterval?

    public var isOverCapacity: Bool {
        guard let availableDuration else { return false }
        return totalEstimatedDuration > availableDuration
    }

    public init(
        picks: [SignalCandidate],
        alsoConsidered: [SignalCandidate] = [],
        totalEstimatedDuration: TimeInterval,
        availableDuration: TimeInterval? = nil
    ) {
        self.picks = picks
        self.alsoConsidered = alsoConsidered
        self.totalEstimatedDuration = totalEstimatedDuration
        self.availableDuration = availableDuration
    }
}

/// Chooses the three-to-five actions that would create the most meaningful
/// progress today.
///
/// A plain "top N by score" list fails in two ways this selector fixes: it
/// happily proposes eleven hours of work, and it fills every slot from whichever
/// project happens to be hottest. So selection is greedy over score with a
/// per-project penalty, and stops once the day is full.
public struct TodaysSignalSelector: Sendable {
    public var minimumPicks: Int
    public var maximumPicks: Int
    /// Each additional pick from the same project is discounted by this factor.
    public var repeatProjectPenalty: Double

    public init(
        minimumPicks: Int = 3,
        maximumPicks: Int = 5,
        repeatProjectPenalty: Double = 0.82
    ) {
        self.minimumPicks = minimumPicks
        self.maximumPicks = maximumPicks
        self.repeatProjectPenalty = repeatProjectPenalty
    }

    public func select(
        from candidates: [SignalCandidate],
        availableDuration: TimeInterval? = nil
    ) -> TodaysSignal {
        // Blocked and parked work is never proposed as today's focus.
        let eligible = candidates.filter { !$0.isBlocked && $0.signal.band != .someday }

        var remaining = eligible.sorted { lhs, rhs in
            if lhs.signal.score != rhs.signal.score { return lhs.signal.score > rhs.signal.score }
            return lhs.id.uuidString < rhs.id.uuidString
        }

        var picks: [SignalCandidate] = []
        var perProject: [UUID: Int] = [:]
        var scheduled: TimeInterval = 0

        while picks.count < maximumPicks, !remaining.isEmpty {
            let index = remaining.indices.max { lhs, rhs in
                effectiveScore(remaining[lhs], perProject: perProject)
                    < effectiveScore(remaining[rhs], perProject: perProject)
            }
            guard let index else { break }
            let candidate = remaining[index]

            // Once the minimum is met, drop work the day cannot hold and keep
            // looking. Skipping rather than stopping matters: a commitment that
            // is already due must still be reachable behind a wall of long
            // tasks, and a short task that genuinely fits should not be lost.
            // Items already due or already blocked out are exempt — hiding them
            // would not make them go away.
            if picks.count >= minimumPicks,
               let availableDuration,
               scheduled + candidate.duration > availableDuration,
               !candidate.isDueTodayOrOverdue,
               !candidate.isScheduledToday {
                remaining.remove(at: index)
                continue
            }

            picks.append(candidate)
            scheduled += candidate.duration
            if let projectID = candidate.projectID {
                perProject[projectID, default: 0] += 1
            }
            remaining.remove(at: index)
        }

        return TodaysSignal(
            picks: picks,
            alsoConsidered: remaining,
            totalEstimatedDuration: scheduled,
            availableDuration: availableDuration
        )
    }

    private func effectiveScore(_ candidate: SignalCandidate, perProject: [UUID: Int]) -> Double {
        var score = candidate.signal.score
        if let projectID = candidate.projectID, let taken = perProject[projectID], taken > 0 {
            score *= pow(repeatProjectPenalty, Double(taken))
        }
        // A commitment that is already due today earns its place on the list.
        if candidate.isDueTodayOrOverdue { score += 6 }
        if candidate.isScheduledToday { score += 3 }
        return score
    }
}
