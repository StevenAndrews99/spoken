import Foundation

/// One factor's contribution to a score, retained so the UI can explain itself.
public struct SignalContribution: Sendable, Equatable, Codable, Identifiable {
    public var factor: SignalFactor
    /// The normalised 0...1 value of this factor for this task.
    public var value: Double
    /// `value * weight`, i.e. how many points of the final score it produced.
    public var contribution: Double

    public var id: SignalFactor { factor }

    public init(factor: SignalFactor, value: Double, contribution: Double) {
        self.factor = factor
        self.value = value
        self.contribution = contribution
    }
}

/// The result of scoring a task.
public struct SignalScore: Sendable, Equatable, Codable {
    /// 0...100.
    public var score: Double
    public var band: SignalBand
    /// True when the band came from a user override rather than the calculation.
    public var isOverridden: Bool
    /// True when unmet prerequisites damped the score.
    public var isBlocked: Bool
    public var contributions: [SignalContribution]

    public init(
        score: Double,
        band: SignalBand,
        isOverridden: Bool = false,
        isBlocked: Bool = false,
        contributions: [SignalContribution] = []
    ) {
        self.score = score
        self.band = band
        self.isOverridden = isOverridden
        self.isBlocked = isBlocked
        self.contributions = contributions
    }

    /// The factors that did the most to lift this score, strongest first.
    public func topDrivers(limit: Int = 2) -> [SignalContribution] {
        contributions
            .filter { $0.contribution > 0.01 }
            .sorted { $0.contribution > $1.contribution }
            .prefix(limit)
            .map { $0 }
    }

    /// A short sentence explaining the score in the product's voice.
    public var explanation: String {
        if isOverridden { return "You set this one yourself." }
        if isBlocked { return "Waiting on something else first." }
        let drivers = topDrivers()
        guard let first = drivers.first else {
            return "Nothing here ties it to a priority yet."
        }
        if drivers.count > 1 {
            return "Because \(first.factor.reason) and \(drivers[1].factor.reason)."
        }
        return "Because \(first.factor.reason)."
    }
}
