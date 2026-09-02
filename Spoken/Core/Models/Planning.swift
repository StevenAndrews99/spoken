import Foundation
import SwiftData
import SpokenKit

/// Where a task sits in a day's plan.
enum PlanSlot: String, Codable, CaseIterable, Sendable {
    /// The three things that would make today count.
    case bigThree
    case secondary
    /// Commitments outside work: dinner, a call, a school run.
    case personal

    var title: String {
        switch self {
        case .bigThree: return "Today's Big 3"
        case .secondary: return "If there's room"
        case .personal: return "Personal"
        }
    }
}

/// One day's intentions. Deliberately small — a daily plan that takes five
/// minutes to fill in will not get filled in.
@Model
final class DailyPlan {
    var id: UUID = UUID()
    /// Normalised to the start of the day.
    var date: Date = Date()
    var intention: String = ""
    var notes: String = ""
    var createdAt: Date = Date()
    var completedAt: Date?

    /// Marked when the user has deliberately set the day aside.
    var isIntentionalRestDay: Bool = false

    @Relationship(deleteRule: .cascade, inverse: \DailyPlanEntry.plan)
    var entries: [DailyPlanEntry] = []

    init(date: Date, intention: String = "") {
        self.date = date
        self.intention = intention
    }

    var isComplete: Bool { completedAt != nil }

    func entries(in slot: PlanSlot) -> [DailyPlanEntry] {
        entries.filter { $0.slot == slot }.sorted { $0.sortOrder < $1.sortOrder }
    }

    var bigThree: [TaskItem] {
        entries(in: .bigThree).compactMap(\.task)
    }

    /// Share of the plan that got done, 0...1.
    var progress: Double {
        let tasks = entries.compactMap(\.task)
        guard !tasks.isEmpty else { return 0 }
        return Double(tasks.filter(\.isComplete).count) / Double(tasks.count)
    }
}

@Model
final class DailyPlanEntry {
    var id: UUID = UUID()
    var slotRaw: String = PlanSlot.bigThree.rawValue
    var sortOrder: Int = 0
    /// Free-text commitments that are not tasks — "leave by 5 for dinner".
    var label: String = ""

    var task: TaskItem?
    var plan: DailyPlan?

    init(slot: PlanSlot, sortOrder: Int = 0, task: TaskItem? = nil, label: String = "") {
        self.slotRaw = slot.rawValue
        self.sortOrder = sortOrder
        self.task = task
        self.label = label
    }

    var slot: PlanSlot {
        get { PlanSlot(rawValue: slotRaw) ?? .bigThree }
        set { slotRaw = newValue.rawValue }
    }
}

enum WeeklyPlanEntryKind: String, Codable, CaseIterable, Sendable {
    case outcome
    case projectFocus
    case roleCommitment
    case personal

    var title: String {
        switch self {
        case .outcome: return "Top outcomes"
        case .projectFocus: return "Projects"
        case .roleCommitment: return "Role commitments"
        case .personal: return "Personal"
        }
    }
}

/// The week's intentions, produced by the guided weekly planning flow.
@Model
final class WeeklyPlan {
    var id: UUID = UUID()
    /// Normalised to the start of the user's week.
    var weekStart: Date = Date()
    var intention: String = ""
    var notes: String = ""
    var createdAt: Date = Date()
    var completedAt: Date?

    @Relationship(deleteRule: .cascade, inverse: \WeeklyPlanEntry.plan)
    var entries: [WeeklyPlanEntry] = []

    init(weekStart: Date, intention: String = "") {
        self.weekStart = weekStart
        self.intention = intention
    }

    var isComplete: Bool { completedAt != nil }

    func entries(of kind: WeeklyPlanEntryKind) -> [WeeklyPlanEntry] {
        entries.filter { $0.kind == kind }.sorted { $0.sortOrder < $1.sortOrder }
    }

    var progress: Double {
        let outcomes = entries(of: .outcome)
        guard !outcomes.isEmpty else { return 0 }
        return Double(outcomes.filter(\.isComplete).count) / Double(outcomes.count)
    }
}

@Model
final class WeeklyPlanEntry {
    var id: UUID = UUID()
    var title: String = ""
    var kindRaw: String = WeeklyPlanEntryKind.outcome.rawValue
    var sortOrder: Int = 0
    var completedAt: Date?

    var task: TaskItem?
    var project: Project?
    var goal: Goal?
    var role: Role?
    var plan: WeeklyPlan?

    init(title: String, kind: WeeklyPlanEntryKind, sortOrder: Int = 0) {
        self.title = title
        self.kindRaw = kind.rawValue
        self.sortOrder = sortOrder
    }

    var kind: WeeklyPlanEntryKind {
        get { WeeklyPlanEntryKind(rawValue: kindRaw) ?? .outcome }
        set { kindRaw = newValue.rawValue }
    }

    var isComplete: Bool { completedAt != nil }
}

/// The numbers a week produced, frozen at review time.
///
/// Stored rather than recomputed so that a review read six months later still
/// shows what the user actually saw, even after tasks have been edited or
/// projects deleted.
struct WeeklyReviewSnapshot: Codable, Sendable, Equatable {
    var signalRatio: Double?
    var meaningfulTasksCompleted: Int = 0
    var lowSignalTasksCompleted: Int = 0
    var tasksPlanned: Int = 0
    var tasksCompleted: Int = 0
    var focusMinutes: Double = 0
    var intentionalMinutes: Double = 0
    var goalsProgressed: Int = 0
    var projectsProgressed: Int = 0
    var milestonesReached: Int = 0
    var habitsCompleted: Int = 0
    var experienceEarned: Int = 0
    var wheelAlignment: Double = 0
    var mostNeglectedSpoke: String?
    var stalledProjectNames: [String] = []
    var repeatedlyPostponedTitles: [String] = []
    var purchasesMade: Int = 0

    init() {}
}

/// A completed weekly review, with the user's own answers alongside the data.
@Model
final class WeeklyReview {
    var id: UUID = UUID()
    var weekStart: Date = Date()
    var createdAt: Date = Date()
    var completedAt: Date?
    var snapshotData: Data?

    @Relationship(deleteRule: .cascade, inverse: \ReviewAnswer.review)
    var answers: [ReviewAnswer] = []

    init(weekStart: Date) {
        self.weekStart = weekStart
    }

    var snapshot: WeeklyReviewSnapshot {
        get {
            guard let snapshotData,
                  let decoded = try? JSONDecoder().decode(WeeklyReviewSnapshot.self, from: snapshotData)
            else { return WeeklyReviewSnapshot() }
            return decoded
        }
        set { snapshotData = try? JSONEncoder().encode(newValue) }
    }

    var isComplete: Bool { completedAt != nil }

    func answer(for prompt: ReviewPrompt) -> ReviewAnswer? {
        answers.first { $0.promptKey == prompt.rawValue }
    }
}

/// The reflection questions. Phrased as things a person would actually ask
/// themselves, not as a performance appraisal.
enum ReviewPrompt: String, Codable, CaseIterable, Sendable {
    case biggestProgress
    case timeWithoutValue
    case shouldStop
    case deservesMore
    case avoiding
    case shouldDelegate
    case shouldBecomeProject

    var question: String {
        switch self {
        case .biggestProgress: return "What created the most progress?"
        case .timeWithoutValue: return "What took time without giving much back?"
        case .shouldStop: return "What should you stop doing?"
        case .deservesMore: return "What deserves more attention next week?"
        case .avoiding: return "What are you avoiding?"
        case .shouldDelegate: return "What could someone else do?"
        case .shouldBecomeProject: return "What has grown into a project?"
        }
    }

    /// Only the first few are asked by default. The rest are there for the
    /// weeks when the user wants to dig.
    var isCore: Bool {
        switch self {
        case .biggestProgress, .timeWithoutValue, .deservesMore: return true
        default: return false
        }
    }
}

@Model
final class ReviewAnswer {
    var id: UUID = UUID()
    var promptKey: String = ""
    var text: String = ""
    var createdAt: Date = Date()

    var review: WeeklyReview?

    init(prompt: ReviewPrompt, text: String = "") {
        self.promptKey = prompt.rawValue
        self.text = text
    }

    var prompt: ReviewPrompt? { ReviewPrompt(rawValue: promptKey) }
}
