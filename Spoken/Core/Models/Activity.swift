import Foundation
import SwiftData
import SpokenKit

/// An append-only record of something the user did.
///
/// Momentum, the Personal Wheel, the Signal Ratio and the weekly review are all
/// derived from these rather than from mutable counters, so history stays
/// truthful even when the underlying task is later edited.
///
/// References are stored as plain identifiers rather than relationships, with
/// the display text denormalised alongside. That is deliberate: deleting a
/// project must not erase the record that the user worked on it, and history
/// still renders correctly afterwards.
@Model
final class ActivityRecord {
    var id: UUID = UUID()
    var kindRaw: String = ActivityKind.taskCompleted.rawValue
    var occurredAt: Date = Date()

    /// What was done, kept verbatim so the trail survives deletion.
    var title: String = ""
    var projectName: String = ""
    var colorTokenRaw: String = PaletteToken.slate.rawValue

    /// The signal score at the moment of completion, not today's recomputation.
    var signalScore: Double = 0
    var signalBandRaw: Int = SignalBand.noise.rawValue
    var duration: TimeInterval = 0
    var experienceAwarded: Int = 0
    /// Importance of the milestone or goal this record refers to.
    var priorityRaw: Int = Priority.normal.rawValue
    /// For KPI records: how much of the remaining gap this movement closed,
    /// normalised to 0...1, so momentum can weigh it against other progress.
    var progressDelta: Double = 0
    /// Rest, family time and recovery. Excluded from the Signal Ratio.
    var isIntentionalTime: Bool = false

    var taskID: UUID?
    var projectID: UUID?
    var goalID: UUID?
    var kpiID: UUID?
    var milestoneID: UUID?

    /// Roles and areas this effort should be credited to. Encoded rather than
    /// stored as an array so the schema stays on types SwiftData and CloudKit
    /// both handle without surprises.
    var spokeIDsData: Data?

    init(
        kind: ActivityKind,
        title: String,
        occurredAt: Date = Date(),
        duration: TimeInterval = 0
    ) {
        self.kindRaw = kind.rawValue
        self.title = title
        self.occurredAt = occurredAt
        self.duration = duration
    }

    var kind: ActivityKind {
        get { ActivityKind(rawValue: kindRaw) ?? .taskCompleted }
        set { kindRaw = newValue.rawValue }
    }

    var signalBand: SignalBand {
        get { SignalBand(rawValue: signalBandRaw) ?? .noise }
        set { signalBandRaw = newValue.rawValue }
    }

    var priority: Priority {
        get { Priority(rawValue: priorityRaw) ?? .normal }
        set { priorityRaw = newValue.rawValue }
    }

    var colorToken: PaletteToken {
        get { PaletteToken(rawValue: colorTokenRaw) ?? .slate }
        set { colorTokenRaw = newValue.rawValue }
    }

    var spokeIDs: [UUID] {
        get {
            guard let spokeIDsData,
                  let decoded = try? JSONDecoder().decode([UUID].self, from: spokeIDsData)
            else { return [] }
            return decoded
        }
        set { spokeIDsData = try? JSONEncoder().encode(newValue) }
    }

    /// The value type the analytics engines consume.
    var completedWork: CompletedWork {
        CompletedWork(
            id: id,
            completedAt: occurredAt,
            band: signalBand,
            duration: duration,
            isIntentionalTime: isIntentionalTime
        )
    }
}

/// Progress, levels and streaks. One row per user.
@Model
final class GamificationProfile {
    var id: UUID = UUID()
    var totalExperience: Int = 0
    var currentStreak: Int = 0
    var bestStreak: Int = 0
    var protectedStreakDays: Int = 0
    var lastMeaningfulDay: Date?
    var updatedAt: Date = Date()

    @Relationship(deleteRule: .cascade, inverse: \Achievement.profile)
    var achievements: [Achievement] = []

    init() {}

    var experience: ExperienceProfile {
        get { ExperienceProfile(totalExperience: totalExperience) }
        set { totalExperience = newValue.totalExperience }
    }

    var level: Int { experience.level }
    var levelProgress: Double { experience.levelProgress }
}

@Model
final class Achievement {
    var id: UUID = UUID()
    var key: String = ""
    var title: String = ""
    var detail: String = ""
    var symbolName: String = "rosette"
    var unlockedAt: Date = Date()

    var profile: GamificationProfile?

    init(key: String, title: String, detail: String = "", symbolName: String = "rosette") {
        self.key = key
        self.title = title
        self.detail = detail
        self.symbolName = symbolName
    }
}

/// Which reminders the user wants, and when.
///
/// One row per kind, all off by default except the planning prompts. An app
/// that notifies about everything is itself noise.
@Model
final class NotificationPreference {
    var id: UUID = UUID()
    var kindRaw: String = NotificationKind.dailyPlanning.rawValue
    var isEnabled: Bool = false
    var hour: Int = 8
    var minute: Int = 0
    /// For weekly reminders. 1 = Sunday.
    var weekday: Int = 1

    init(kind: NotificationKind, isEnabled: Bool = false, hour: Int = 8, minute: Int = 0, weekday: Int = 1) {
        self.kindRaw = kind.rawValue
        self.isEnabled = isEnabled
        self.hour = hour
        self.minute = minute
        self.weekday = weekday
    }

    var kind: NotificationKind {
        get { NotificationKind(rawValue: kindRaw) ?? .dailyPlanning }
        set { kindRaw = newValue.rawValue }
    }
}

enum NotificationKind: String, Codable, CaseIterable, Sendable {
    case dailyPlanning
    case weeklyPlanning
    case weeklyReview
    case taskDue
    case focusBlockStarting
    case goalDeadlineApproaching
    case staleHighSignalTask
    case kpiUpdateDue
    case plannedPurchaseDue
    case milestoneReached

    var title: String {
        switch self {
        case .dailyPlanning: return "Daily planning"
        case .weeklyPlanning: return "Weekly planning"
        case .weeklyReview: return "Weekly review"
        case .taskDue: return "Task due"
        case .focusBlockStarting: return "Focus block starting"
        case .goalDeadlineApproaching: return "Goal deadline approaching"
        case .staleHighSignalTask: return "Important work going stale"
        case .kpiUpdateDue: return "Time to update a number"
        case .plannedPurchaseDue: return "Planned purchase coming up"
        case .milestoneReached: return "Milestone reached"
        }
    }

    var detail: String {
        switch self {
        case .dailyPlanning: return "A short nudge to set today's Big 3."
        case .weeklyPlanning: return "A reminder to plan the week ahead."
        case .weeklyReview: return "A reminder to look back at the week."
        case .taskDue: return "When something with a hard deadline is due."
        case .focusBlockStarting: return "Just before a focus block begins."
        case .goalDeadlineApproaching: return "When a goal's target date is close."
        case .staleHighSignalTask: return "When important work keeps getting pushed."
        case .kpiUpdateDue: return "When a number you track is due an update."
        case .plannedPurchaseDue: return "When a planned purchase date arrives."
        case .milestoneReached: return "When you reach a milestone."
        }
    }

    /// Sensible starting point: only the planning rhythm is on.
    var isOnByDefault: Bool {
        self == .dailyPlanning || self == .weeklyPlanning || self == .weeklyReview
    }

    var isWeekly: Bool {
        self == .weeklyPlanning || self == .weeklyReview
    }
}
