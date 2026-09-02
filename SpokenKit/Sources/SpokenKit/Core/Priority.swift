import Foundation

/// A five-step priority scale shared by tasks, projects, goals and purchases.
///
/// Priority is deliberately *not* the same thing as a signal score. Priority is
/// what the user declares; signal is what the engine calculates from priority
/// plus everything else it knows.
public enum Priority: Int, Codable, CaseIterable, Sendable, Comparable {
    case someday = 0
    case low = 1
    case normal = 2
    case high = 3
    case critical = 4

    public static func < (lhs: Priority, rhs: Priority) -> Bool {
        lhs.rawValue < rhs.rawValue
    }

    /// 0...1 representation used by the scoring engines.
    public var normalized: Double {
        switch self {
        case .someday: return 0.0
        case .low: return 0.25
        case .normal: return 0.5
        case .high: return 0.75
        case .critical: return 1.0
        }
    }

    public var title: String {
        switch self {
        case .someday: return "Someday"
        case .low: return "Low"
        case .normal: return "Normal"
        case .high: return "High"
        case .critical: return "Critical"
        }
    }
}
