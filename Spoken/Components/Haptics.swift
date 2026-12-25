import UIKit

/// Haptics for state changes that matter. Completing something meaningful
/// should feel different from ticking off a chore, and nothing else vibrates.
@MainActor
enum Haptics {
    static func taskCompleted(isMeaningful: Bool) {
        if isMeaningful {
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        } else {
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }

    static func milestone() {
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }

    static func levelUp() {
        let generator = UIImpactFeedbackGenerator(style: .medium)
        generator.impactOccurred(intensity: 1.0)
    }

    static func selection() {
        UISelectionFeedbackGenerator().selectionChanged()
    }

    static func light() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    static func warning() {
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
    }
}
