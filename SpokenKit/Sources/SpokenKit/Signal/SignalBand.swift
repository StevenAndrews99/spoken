import Foundation

/// The user-facing bucket a signal score falls into.
///
/// Bands exist because a bare 0–100 number is not something a person can act on.
/// The wording is deliberately gentle: `.noise` is a statement about *timing*,
/// not about worth.
public enum SignalBand: Int, Codable, CaseIterable, Sendable, Comparable {
    case someday = 0
    case noise = 1
    case low = 2
    case signal = 3
    case high = 4
    case critical = 5

    public static func < (lhs: SignalBand, rhs: SignalBand) -> Bool {
        lhs.rawValue < rhs.rawValue
    }

    /// Score thresholds. A score at or above `minimumScore` earns the band.
    public var minimumScore: Double {
        switch self {
        case .someday: return 0
        case .noise: return 0
        case .low: return 25
        case .signal: return 42
        case .high: return 62
        case .critical: return 80
        }
    }

    public static func band(forScore score: Double) -> SignalBand {
        switch score {
        case SignalBand.critical.minimumScore...: return .critical
        case SignalBand.high.minimumScore...: return .high
        case SignalBand.signal.minimumScore...: return .signal
        case SignalBand.low.minimumScore...: return .low
        default: return .noise
        }
    }

    public var title: String {
        switch self {
        case .critical: return "Critical Signal"
        case .high: return "High Signal"
        case .signal: return "Signal"
        case .low: return "Low Signal"
        case .noise: return "Noise"
        case .someday: return "Someday"
        }
    }

    /// Short form for dense UI such as task rows and widgets.
    public var shortTitle: String {
        switch self {
        case .critical: return "Critical"
        case .high: return "High"
        case .signal: return "Signal"
        case .low: return "Low"
        case .noise: return "Noise"
        case .someday: return "Someday"
        }
    }

    /// Everything at `.signal` and above counts as meaningful work when
    /// computing the weekly Signal Ratio.
    public var isMeaningful: Bool { self >= .signal }

    /// Bands that belong in the Noise Filter review queue.
    public var needsReview: Bool { self == .noise || self == .low }
}

public extension SignalBand {
    /// The score interval this band occupies. Used when the user overrides a
    /// band: the computed score is clamped into the chosen band so ordering
    /// inside the band is still driven by the calculation.
    var scoreRange: ClosedRange<Double> {
        switch self {
        case .critical: return 80...100
        case .high: return 62...79.99
        case .signal: return 42...61.99
        case .low: return 25...41.99
        case .noise: return 0...24.99
        case .someday: return 0...24.99
        }
    }
}
