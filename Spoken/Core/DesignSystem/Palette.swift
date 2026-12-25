import SwiftUI
import UIKit

/// The restrained pastel set every project, role and area draws from.
///
/// Colours are tokens rather than raw hex so that a stored `Project` keeps its
/// identity across a redesign, and so light and dark are always defined
/// together — a colour with only one definition is how dark mode breaks.
enum PaletteToken: String, Codable, CaseIterable, Sendable {
    case blue
    case lavender
    case sage
    case peach
    case yellow
    case rose
    case clay
    case mint
    case slate
    case sand

    var title: String {
        switch self {
        case .blue: return "Blue"
        case .lavender: return "Lavender"
        case .sage: return "Sage"
        case .peach: return "Peach"
        case .yellow: return "Yellow"
        case .rose: return "Rose"
        case .clay: return "Clay"
        case .mint: return "Mint"
        case .slate: return "Slate"
        case .sand: return "Sand"
        }
    }

    /// The saturated form, for icons, strokes and fills.
    var color: Color {
        switch self {
        case .blue: return Color(light: 0x6E9BE8, dark: 0x8FB2EE)
        case .lavender: return Color(light: 0xA08CD8, dark: 0xB6A4E4)
        case .sage: return Color(light: 0x7FA98A, dark: 0x96BFA1)
        case .peach: return Color(light: 0xE09877, dark: 0xEDB093)
        case .yellow: return Color(light: 0xD9B45C, dark: 0xE8CA85)
        case .rose: return Color(light: 0xDE8CA0, dark: 0xE8A6B6)
        case .clay: return Color(light: 0xC08A6E, dark: 0xD0A288)
        case .mint: return Color(light: 0x6FBFA8, dark: 0x8CD0BC)
        case .slate: return Color(light: 0x7E8896, dark: 0x98A2AF)
        case .sand: return Color(light: 0xBFA47C, dark: 0xD6C2A4)
        }
    }

    /// A quiet tint for chip and card backgrounds. Kept light enough that
    /// primary text stays readable on top of it in both appearances.
    var soft: Color {
        switch self {
        case .blue: return Color(light: 0xEAF1FC, dark: 0x232B38)
        case .lavender: return Color(light: 0xF0EBFA, dark: 0x2B2639)
        case .sage: return Color(light: 0xEAF2EC, dark: 0x222E26)
        case .peach: return Color(light: 0xFBEDE6, dark: 0x36271F)
        case .yellow: return Color(light: 0xFAF1DC, dark: 0x342C1C)
        case .rose: return Color(light: 0xFAEAEE, dark: 0x352429)
        case .clay: return Color(light: 0xF6EAE3, dark: 0x322620)
        case .mint: return Color(light: 0xE6F4F0, dark: 0x1F302B)
        case .slate: return Color(light: 0xEDEFF2, dark: 0x272A2F)
        case .sand: return Color(light: 0xF6F0E5, dark: 0x302A20)
        }
    }
}

extension Color {
    /// Builds a colour that resolves per appearance.
    ///
    /// Every palette entry defines both halves. Anything defined only inside a
    /// dark-mode branch is a bug waiting to happen.
    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { traits in
            UIColor(rgb: traits.userInterfaceStyle == .dark ? dark : light)
        })
    }
}

extension UIColor {
    convenience init(rgb: UInt32) {
        self.init(
            red: CGFloat((rgb >> 16) & 0xFF) / 255,
            green: CGFloat((rgb >> 8) & 0xFF) / 255,
            blue: CGFloat(rgb & 0xFF) / 255,
            alpha: 1
        )
    }
}
