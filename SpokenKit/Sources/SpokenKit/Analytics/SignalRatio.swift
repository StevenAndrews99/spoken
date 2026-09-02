import Foundation

/// One completed piece of tracked work, as the analytics layer sees it.
public struct CompletedWork: Sendable, Equatable, Identifiable {
    public var id: UUID
    public var completedAt: Date
    public var band: SignalBand
    /// Actual duration where the user tracked one, estimate otherwise.
    public var duration: TimeInterval
    /// Rest, family time, recovery — time the user *meant* to spend this way.
    ///
    /// Intentional time is excluded from the ratio entirely. It is neither
    /// signal nor noise, and a restful week must not read as a failed one.
    public var isIntentionalTime: Bool

    public init(
        id: UUID = UUID(),
        completedAt: Date,
        band: SignalBand,
        duration: TimeInterval,
        isIntentionalTime: Bool = false
    ) {
        self.id = id
        self.completedAt = completedAt
        self.band = band
        self.duration = duration
        self.isIntentionalTime = isIntentionalTime
    }
}

public struct SignalRatio: Sendable, Equatable, Codable {
    /// 0...1, or nil when nothing was tracked.
    public var value: Double?
    public var meaningfulDuration: TimeInterval
    public var totalDuration: TimeInterval
    public var intentionalDuration: TimeInterval
    public var meaningfulCount: Int
    public var totalCount: Int

    public var percentage: Int? {
        value.map { Int(($0 * 100).rounded()) }
    }

    public init(
        value: Double?,
        meaningfulDuration: TimeInterval,
        totalDuration: TimeInterval,
        intentionalDuration: TimeInterval,
        meaningfulCount: Int,
        totalCount: Int
    ) {
        self.value = value
        self.meaningfulDuration = meaningfulDuration
        self.totalDuration = totalDuration
        self.intentionalDuration = intentionalDuration
        self.meaningfulCount = meaningfulCount
        self.totalCount = totalCount
    }

    public static let empty = SignalRatio(
        value: nil,
        meaningfulDuration: 0,
        totalDuration: 0,
        intentionalDuration: 0,
        meaningfulCount: 0,
        totalCount: 0
    )

    /// Plain-language reading. Directional, never presented as a score out of
    /// ten — this is a compass, not a grade.
    public var summary: String {
        guard let percentage else { return "Nothing tracked yet this week." }
        switch percentage {
        case 75...: return "Most of your effort went toward what matters."
        case 50..<75: return "A solid share of your time landed on priority work."
        case 25..<50: return "A lot of the week went to smaller things."
        default: return "Little of this week's work connected to your priorities."
        }
    }
}

/// Computes the share of tracked effort that went to meaningful work.
///
/// Time-weighted by default: spending four hours on one important thing should
/// read better than ticking off eight trivial ones, which a count-based ratio
/// gets backwards.
public struct SignalRatioCalculator: Sendable {
    public enum Basis: Sendable { case timeWeighted, count }

    public var basis: Basis

    public init(basis: Basis = .timeWeighted) {
        self.basis = basis
    }

    public func ratio(for work: [CompletedWork], in range: Range<Date>) -> SignalRatio {
        let inRange = work.filter { range.contains($0.completedAt) }
        let tracked = inRange.filter { !$0.isIntentionalTime }
        let intentional = inRange.filter(\.isIntentionalTime).reduce(0) { $0 + $1.duration }

        let meaningful = tracked.filter { $0.band.isMeaningful }
        let meaningfulDuration = meaningful.reduce(0) { $0 + $1.duration }
        let totalDuration = tracked.reduce(0) { $0 + $1.duration }

        let value: Double?
        switch basis {
        case .timeWeighted:
            value = totalDuration > 0 ? Scoring.unit(meaningfulDuration / totalDuration) : nil
        case .count:
            value = tracked.isEmpty ? nil : Scoring.unit(Double(meaningful.count) / Double(tracked.count))
        }

        return SignalRatio(
            value: value.map { $0.rounded(places: 4) },
            meaningfulDuration: meaningfulDuration,
            totalDuration: totalDuration,
            intentionalDuration: intentional,
            meaningfulCount: meaningful.count,
            totalCount: tracked.count
        )
    }
}

/// Signal ratio across several consecutive periods, for the trend line.
public struct SignalRatioTrend: Sendable, Equatable {
    public var current: SignalRatio
    public var previous: SignalRatio
    public var recent: [SignalRatio]

    public init(current: SignalRatio, previous: SignalRatio, recent: [SignalRatio]) {
        self.current = current
        self.previous = previous
        self.recent = recent
    }

    /// Mean of the periods that actually contain data.
    public var average: Double? {
        let values = recent.compactMap(\.value)
        guard !values.isEmpty else { return nil }
        return (values.reduce(0, +) / Double(values.count)).rounded(places: 4)
    }

    public var change: Double? {
        guard let current = current.value, let previous = previous.value else { return nil }
        return (current - previous).rounded(places: 4)
    }
}
