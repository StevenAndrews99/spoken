import Foundation

/// Anything that can turn a `SignalInput` into a `SignalScore`.
///
/// The protocol exists so the deterministic engine can later be wrapped or
/// replaced (personalised weights, an on-device model) without any view or
/// repository changing.
public protocol SignalScoring: Sendable {
    func score(_ input: SignalInput, now: Date) -> SignalScore
}

/// The v1 Signal Engine: deterministic, explainable, no network, no model.
///
/// Design rules baked in here:
/// * Urgency is scaled by importance, so a trivial task due today cannot
///   outrank consequential strategic work.
/// * Effort carries a deliberately tiny weight — it breaks ties between
///   otherwise-equal work, it does not decide what matters.
/// * Blocked work is damped rather than hidden: it still matters, it just is
///   not actionable yet.
/// * Every score keeps its per-factor contributions so the UI can say why.
public struct SignalEngine: SignalScoring {
    public var weights: SignalWeights

    public init(weights: SignalWeights = .default) {
        self.weights = weights
    }

    public func score(_ input: SignalInput, now: Date = Date()) -> SignalScore {
        let importance = input.importance.normalized

        let values: [SignalFactor: Double] = [
            .alignment: alignmentFactor(input),
            .importance: importance,
            .urgency: effectiveUrgency(input, now: now, importance: importance),
            .leverage: Scoring.diminishing(count: input.unlocksCount, scale: 2),
            .dependency: input.othersAreWaiting ? 1 : 0,
            .effort: effortFactor(input.estimatedDuration),
            .staleness: Scoring.diminishing(count: input.postponementCount, scale: 3)
        ]

        let total = weights.totalWeight
        var weighted = 0.0
        var contributions: [SignalContribution] = []
        contributions.reserveCapacity(SignalFactor.allCases.count)

        for factor in SignalFactor.allCases {
            let value = Scoring.unit(values[factor] ?? 0)
            let weight = weights.weight(for: factor)
            let points = total > 0 ? (value * weight / total) : 0
            weighted += points
            contributions.append(
                SignalContribution(
                    factor: factor,
                    value: value.rounded(places: 3),
                    contribution: (points * 100).rounded(places: 2)
                )
            )
        }

        var raw = Scoring.unit(weighted) * 100
        if input.isBlocked {
            raw *= weights.blockedMultiplier
        }
        raw = raw.rounded(places: 1)

        // Parked work keeps its computed score for ordering but is always
        // presented as Someday.
        if input.isSomeday {
            return SignalScore(
                score: Scoring.clamp(raw, SignalBand.someday.scoreRange),
                band: .someday,
                isBlocked: input.isBlocked,
                contributions: contributions
            )
        }

        if let manual = input.manualBand {
            return SignalScore(
                score: Scoring.clamp(raw, manual.scoreRange),
                band: manual,
                isOverridden: true,
                isBlocked: input.isBlocked,
                contributions: contributions
            )
        }

        return SignalScore(
            score: raw,
            band: SignalBand.band(forScore: raw),
            isBlocked: input.isBlocked,
            contributions: contributions
        )
    }

    // MARK: - Factors

    /// How strongly this action supports something the user has said matters.
    ///
    /// Unlinked work sits at a neutral baseline rather than being punished —
    /// plenty of legitimate tasks never belong to a project.
    private func alignmentFactor(_ input: SignalInput) -> Double {
        let baseline = 0.35
        var linked: [Double] = []

        if let project = input.project {
            linked.append(project.isActive ? project.priority.normalized : project.priority.normalized * 0.4)
        }
        if let goal = input.goal {
            linked.append(goal.isActive ? goal.priority.normalized : goal.priority.normalized * 0.4)
        }

        guard !linked.isEmpty else { return baseline }

        let average = linked.reduce(0, +) / Double(linked.count)
        let strongest = linked.max() ?? 0
        // Lean on the strongest link so one important connection is not diluted
        // by a second, weaker one.
        let blend = strongest * 0.6 + average * 0.4

        var alignment = baseline + (1 - baseline) * blend

        // A goal within reach deserves a small closing push.
        if let goal = input.goal, goal.isActive, goal.progress >= 0.6 {
            alignment += 0.05 * goal.progress
        }
        return Scoring.unit(alignment)
    }

    /// Raw deadline pressure from the task and, more weakly, from the deadlines
    /// of the project or goal it serves.
    private func rawUrgency(_ input: SignalInput, now: Date) -> Double {
        var urgency = deadlineUrgency(
            input.dueDate,
            now: now,
            isHard: input.isHardDeadline
        ) ?? 0.12

        // An imminent project or goal deadline makes its work more pressing even
        // when the individual task carries no date of its own.
        let inherited = [input.project?.targetDate, input.goal?.targetDate]
            .compactMap { deadlineUrgency($0, now: now, isHard: true) }
            .max()
        if let inherited {
            urgency = max(urgency, inherited * 0.6)
        }
        return Scoring.unit(urgency)
    }

    private func deadlineUrgency(_ date: Date?, now: Date, isHard: Bool) -> Double? {
        guard let date else { return nil }
        let days = date.timeIntervalSince(now) / 86_400
        let raw: Double
        if days <= 0 {
            raw = 1.0
        } else {
            raw = 0.85 * Scoring.decay(age: days, halfLife: weights.urgencyHalfLifeDays) + 0.15
        }
        return isHard ? raw : raw * 0.75
    }

    /// Urgency scaled by importance.
    ///
    /// This single line is what stops the app becoming a deadline treadmill:
    /// being due today only counts fully if the outcome actually matters.
    private func effectiveUrgency(_ input: SignalInput, now: Date, importance: Double) -> Double {
        let floor = Scoring.unit(weights.urgencyImportanceFloor)
        let scale = floor + (1 - floor) * importance
        return rawUrgency(input, now: now) * scale
    }

    /// A gentle bias toward work that can actually be finished in the time
    /// available. Weighted low on purpose.
    private func effortFactor(_ duration: TimeInterval?) -> Double {
        guard let duration, duration > 0 else { return 0.5 }
        let minutes = duration / 60
        switch minutes {
        case ..<15: return 0.90
        case ..<30: return 0.75
        case ..<60: return 0.55
        case ..<120: return 0.35
        default: return 0.20
        }
    }
}
