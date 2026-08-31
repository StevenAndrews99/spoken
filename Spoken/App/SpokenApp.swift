import SwiftUI
import SwiftData
import SpokenKit

@main
struct SpokenApp: App {
    @State private var model: AppModel

    init() {
        let (container, didFallBack) = SpokenContainer.makeContainer()
        _model = State(initialValue: AppModel(container: container, isUsingFallbackStore: didFallBack))
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .environment(model.calendar)
                .environment(model.notifications)
                .tint(Theme.Colors.accent)
        }
        .modelContainer(model.container)
    }
}

/// App-wide state that outlives any one screen.
///
/// Deliberately small. Anything a single feature owns lives in that feature's
/// own model; this holds only what genuinely crosses the whole app.
@MainActor
@Observable
final class AppModel {
    let container: ModelContainer
    let calendar = CalendarService()
    let notifications = NotificationService()

    /// True when the store on disk could not be opened and the app is running
    /// in memory. Surfaced to the user rather than swallowed.
    let isUsingFallbackStore: Bool

    var selectedTab: AppTab = .today
    var isShowingQuickCapture = false
    var isShowingSearch = false

    /// Set when something worth marking has just happened, so exactly one
    /// celebration is shown and then cleared.
    var pendingCelebration: Celebration?

    private var lastRefreshedDay: Date?

    init(container: ModelContainer, isUsingFallbackStore: Bool) {
        self.container = container
        self.isUsingFallbackStore = isUsingFallbackStore
    }

    var context: ModelContext { container.mainContext }

    func bootstrap(now: Date = Date()) {
        AppBootstrap(context: context).run(now: now)
        lastRefreshedDay = Calendar.current.startOfDay(for: now)
    }

    /// Signal scores depend on the date, so they go stale overnight even if the
    /// user changed nothing. Re-derive on the first foreground of a new day.
    func refreshIfDayChanged(now: Date = Date()) {
        let today = Calendar.current.startOfDay(for: now)
        guard lastRefreshedDay != today else { return }
        AppBootstrap(context: context).refreshDerivedState(now: now)
        lastRefreshedDay = today
    }

    func celebrate(_ celebration: Celebration) {
        pendingCelebration = celebration
    }
}

/// Something worth a brief, quiet moment of acknowledgement.
struct Celebration: Identifiable, Equatable {
    var id = UUID()
    var title: String
    var message: String
    var experience: Int?
    var expression: MascotView.Expression = .pleased

    static func taskCompleted(_ outcome: TaskCompletionOutcome, title: String) -> Celebration? {
        if let milestone = outcome.milestoneReached {
            return Celebration(
                title: "Milestone reached",
                message: milestone,
                experience: outcome.award.amount,
                expression: .celebrating
            )
        }
        if outcome.award.didLevelUp {
            return Celebration(
                title: "Level \(outcome.award.newLevel)",
                message: "That's a good stretch of work.",
                experience: outcome.award.amount,
                expression: .celebrating
            )
        }
        if let unlocked = outcome.award.unlocked.first {
            return Celebration(
                title: unlocked,
                message: "Nice run.",
                experience: outcome.award.amount,
                expression: .celebrating
            )
        }
        // Ordinary completions get a haptic, not a popup.
        guard outcome.band >= .critical else { return nil }
        return Celebration(
            title: "That's a big one",
            message: title,
            experience: outcome.award.amount,
            expression: .celebrating
        )
    }
}
