import Foundation
import SwiftData
import SpokenKit

/// Work that has to happen when the app opens.
///
/// Signal scores depend on today's date, not only on edits, so a task that was
/// "due in three days" yesterday has to be rescored before the user sees it.
/// Doing that once at launch and again at midnight is far cheaper than
/// recomputing inside every view body.
@MainActor
struct AppBootstrap {
    let context: ModelContext

    init(context: ModelContext) {
        self.context = context
    }

    func run(now: Date = Date()) {
        ensureProfile()
        NotificationService.seedPreferences(in: context)
        _ = PurchaseService(context: context).generalList()
        refreshDerivedState(now: now)
        try? context.save()
    }

    /// Rescores tasks and recomputes project momentum. Safe to call repeatedly.
    func refreshDerivedState(now: Date = Date()) {
        let profile = ensureProfile()
        SignalService(weights: profile.signalWeights).refreshAll(in: context, now: now)
        MomentumService(context: context).refreshAll(now: now)
        GamificationService(context: context).refreshStreak(now: now)
    }

    @discardableResult
    func ensureProfile() -> UserProfile {
        let descriptor = FetchDescriptor<UserProfile>()
        if let existing = try? context.fetch(descriptor).first { return existing }
        let profile = UserProfile()
        context.insert(profile)
        return profile
    }

    func gamificationProfile() -> GamificationProfile {
        GamificationService(context: context).profile()
    }
}
