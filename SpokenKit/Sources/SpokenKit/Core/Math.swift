import Foundation

/// Small numeric helpers shared by the scoring engines.
public enum Scoring {
    /// Clamps a value into a closed range.
    public static func clamp<T: Comparable>(_ value: T, _ range: ClosedRange<T>) -> T {
        min(max(value, range.lowerBound), range.upperBound)
    }

    /// Clamps to the 0...1 unit interval.
    public static func unit(_ value: Double) -> Double {
        clamp(value, 0...1)
    }

    /// Exponential decay with a half-life, expressed in the same units as `age`.
    ///
    /// Returns 1.0 at `age == 0` and 0.5 at `age == halfLife`.
    public static func decay(age: Double, halfLife: Double) -> Double {
        guard halfLife > 0 else { return age <= 0 ? 1 : 0 }
        guard age > 0 else { return 1 }
        return pow(0.5, age / halfLife)
    }

    /// Saturating curve mapping `0..<∞` onto `0..<1`.
    ///
    /// Used wherever "more" should mean "more, but with diminishing returns" —
    /// fifteen trivial completions must not out-weigh one real milestone.
    public static func saturate(_ value: Double, midpoint: Double) -> Double {
        guard value > 0, midpoint > 0 else { return 0 }
        return value / (value + midpoint)
    }

    /// Diminishing-returns curve for small integer counts.
    public static func diminishing(count: Int, scale: Double) -> Double {
        guard count > 0, scale > 0 else { return 0 }
        return 1 - exp(-Double(count) / scale)
    }
}

public extension Double {
    /// Rounds to a fixed number of decimal places. Keeps stored scores stable
    /// across recalculation so SwiftUI does not re-diff on floating-point noise.
    func rounded(places: Int) -> Double {
        let factor = pow(10.0, Double(places))
        return (self * factor).rounded() / factor
    }
}
