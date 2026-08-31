import Foundation
import SwiftData

/// The persistence root.
///
/// Local-first by design: everything works with no network, and sync is an
/// addition rather than a dependency. Two constraints follow from planning for
/// CloudKit later, and both are honoured throughout the schema:
///
/// * Every property is optional or has a default value.
/// * No unique constraints, because CloudKit cannot enforce them.
///
/// Meeting those now means turning on `.automatic` sync is a configuration
/// change rather than a migration.
enum SpokenContainer {

    /// Every model in the store. Adding an entity means adding it here.
    static let schema = Schema([
        UserProfile.self,
        Role.self,
        LifeArea.self,
        Tag.self,
        Project.self,
        Goal.self,
        Milestone.self,
        KPI.self,
        KPIMeasurement.self,
        TaskItem.self,
        Subtask.self,
        Habit.self,
        HabitCompletion.self,
        CaptureItem.self,
        Note.self,
        Resource.self,
        PurchaseList.self,
        PurchaseItem.self,
        RecurringCostItem.self,
        DailyPlan.self,
        DailyPlanEntry.self,
        WeeklyPlan.self,
        WeeklyPlanEntry.self,
        WeeklyReview.self,
        ReviewAnswer.self,
        TimeBlock.self,
        FocusSession.self,
        ActivityRecord.self,
        GamificationProfile.self,
        Achievement.self,
        NotificationPreference.self
    ])

    /// The live store.
    ///
    /// If it cannot be opened the app falls back to an in-memory store rather
    /// than crashing on launch. The user gets a working app and a clear warning
    /// instead of a dead icon, and their file on disk is left untouched for
    /// recovery.
    static func makeContainer(inMemory: Bool = false) -> (container: ModelContainer, didFallBack: Bool) {
        let configuration = ModelConfiguration(
            schema: schema,
            isStoredInMemoryOnly: inMemory
        )

        do {
            return (try ModelContainer(for: schema, configurations: [configuration]), false)
        } catch {
            let fallback = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
            guard let container = try? ModelContainer(for: schema, configurations: [fallback]) else {
                // An in-memory store failing means the schema itself is invalid,
                // which is a programming error rather than a runtime condition.
                fatalError("Could not create an in-memory store: \(error)")
            }
            return (container, true)
        }
    }

    /// An in-memory container seeded with sample data, for previews and tests.
    @MainActor
    static func previewContainer() -> ModelContainer {
        let configuration = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
        guard let container = try? ModelContainer(for: schema, configurations: [configuration]) else {
            fatalError("Could not create the preview store")
        }
        SampleData.seed(into: container.mainContext)
        return container
    }
}
