import SwiftUI
import SpokenKit

/// Design tokens. Everything visual reads from here so the product stays one
/// system rather than a hundred local decisions.
enum Theme {

    // MARK: - Surfaces

    enum Colors {
        /// Warm off-white in light, warm near-black in dark.
        static let background = Color(light: 0xFAF8F5, dark: 0x141312)
        static let surface = Color(light: 0xFFFFFF, dark: 0x1E1D1B)
        static let surfaceMuted = Color(light: 0xF2EFEA, dark: 0x262523)
        static let separator = Color(light: 0xE6E1D9, dark: 0x33322F)

        static let textPrimary = Color(light: 0x2A2724, dark: 0xF2EFEA)
        static let textSecondary = Color(light: 0x6B655E, dark: 0xA8A29A)
        static let textTertiary = Color(light: 0x9A938A, dark: 0x7A756D)

        static let accent = PaletteToken.blue.color
        static let positive = PaletteToken.sage.color
        static let attention = PaletteToken.peach.color
    }

    // MARK: - Spacing

    /// A 4pt base scale. Named rather than numeric so layouts stay consistent
    /// and are easy to retune in one place.
    enum Spacing {
        static let xxs: CGFloat = 2
        static let xs: CGFloat = 4
        static let s: CGFloat = 8
        static let m: CGFloat = 12
        static let l: CGFloat = 16
        static let xl: CGFloat = 24
        static let xxl: CGFloat = 32
        static let xxxl: CGFloat = 48
    }

    enum Radius {
        static let small: CGFloat = 8
        static let medium: CGFloat = 12
        static let card: CGFloat = 16
        static let large: CGFloat = 20
        static let pill: CGFloat = 999
    }

    // MARK: - Type

    /// Every style is built from a semantic `Font.TextStyle`, so Dynamic Type
    /// works everywhere without per-view handling.
    enum Typography {
        static let largeTitle = Font.system(.largeTitle, design: .rounded, weight: .semibold)
        static let title = Font.system(.title2, design: .rounded, weight: .semibold)
        static let sectionHeader = Font.system(.subheadline, design: .rounded, weight: .semibold)
        static let cardTitle = Font.system(.headline, design: .rounded, weight: .semibold)
        static let body = Font.system(.body, design: .rounded)
        static let callout = Font.system(.callout, design: .rounded)
        static let caption = Font.system(.caption, design: .rounded)
        static let badge = Font.system(.caption2, design: .rounded, weight: .semibold)
        /// Tabular figures, so numbers do not jitter as they count up.
        static let metric = Font.system(.title, design: .rounded, weight: .semibold).monospacedDigit()
        static let metricSmall = Font.system(.headline, design: .rounded, weight: .semibold).monospacedDigit()
    }

    // MARK: - Motion

    /// Animation exists to explain a state change, never for decoration.
    /// Every one of these is short enough to feel instant.
    enum Motion {
        static let quick = Animation.easeOut(duration: 0.18)
        static let standard = Animation.spring(response: 0.34, dampingFraction: 0.82)
        static let gentle = Animation.spring(response: 0.5, dampingFraction: 0.85)
        static let celebrate = Animation.spring(response: 0.42, dampingFraction: 0.62)
    }

    /// A single soft shadow. No stacked or oversized shadows anywhere.
    enum Shadow {
        static let color = Color.black.opacity(0.06)
        static let radius: CGFloat = 10
        static let y: CGFloat = 2
    }
}

// MARK: - Signal presentation

extension SignalBand {
    var color: PaletteToken {
        switch self {
        case .critical: return .peach
        case .high: return .blue
        case .signal: return .sage
        case .low: return .slate
        // Noise is neutral, never red. It is a statement about timing, not worth.
        case .noise: return .slate
        case .someday: return .lavender
        }
    }

    var symbolName: String {
        switch self {
        case .critical: return "waveform.badge.exclamationmark"
        case .high: return "waveform"
        case .signal: return "waveform"
        case .low: return "waveform.slash"
        case .noise: return "waveform.slash"
        case .someday: return "moon.stars"
        }
    }

    /// How strongly the badge is drawn. Low-signal work is stated quietly
    /// rather than flagged.
    var isProminent: Bool { self >= .high }
}

extension MomentumState {
    var color: PaletteToken {
        switch self {
        case .accelerating: return .mint
        case .moving: return .sage
        case .steady: return .blue
        case .stalling: return .yellow
        case .dormant: return .slate
        }
    }

    var symbolName: String {
        switch self {
        case .accelerating: return "chevron.up.2"
        case .moving: return "chevron.up"
        case .steady: return "equal"
        case .stalling: return "chevron.down"
        case .dormant: return "moon.zzz"
        }
    }
}

extension Priority {
    var color: PaletteToken {
        switch self {
        case .critical: return .peach
        case .high: return .clay
        case .normal: return .slate
        case .low: return .slate
        case .someday: return .lavender
        }
    }
}

extension PurchaseStatus {
    var color: PaletteToken {
        switch self {
        case .idea, .researching: return .slate
        case .saved: return .lavender
        case .planned, .readyToBuy: return .blue
        case .ordered: return .yellow
        case .purchased: return .sage
        case .canceled: return .slate
        }
    }

    var symbolName: String {
        switch self {
        case .idea: return "lightbulb"
        case .researching: return "magnifyingglass"
        case .saved: return "bookmark"
        case .planned: return "calendar"
        case .readyToBuy: return "cart"
        case .ordered: return "shippingbox"
        case .purchased: return "checkmark.circle.fill"
        case .canceled: return "xmark.circle"
        }
    }
}
