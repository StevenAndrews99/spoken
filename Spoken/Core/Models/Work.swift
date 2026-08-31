import Foundation
import SwiftData
import SpokenKit

/// An initiative the user is actively working on.
@Model
final class Project {
    var id: UUID = UUID()
    var name: String = ""
    var detail: String = ""
    var emoji: String = ""
    var symbolName: String = "folder"
    var colorTokenRaw: String = PaletteToken.blue.rawValue
    var statusRaw: String = ProjectStatus.active.rawValue
    var priorityRaw: Int = Priority.normal.rawValue

    var startDate: Date?
    var targetDate: Date?
    var completedAt: Date?
    var createdAt: Date = Date()
    var sortOrder: Int = 0

    /// Last computed momentum, cached so lists and the dashboard do not
    /// recompute a rolling window inside a SwiftUI body.
    var momentumScore: Double = 0
    var momentumStateRaw: Int = MomentumState.dormant.rawValue
    var momentumUpdatedAt: Date?

    // Tasks and purchases are deliberately nullified rather than cascaded:
    // deleting a project must not silently destroy work or a shopping list the
    // user still cares about. Things the project genuinely owns cascade.
    @Relationship(deleteRule: .nullify, inverse: \TaskItem.project)
    var tasks: [TaskItem] = []

    @Relationship(deleteRule: .nullify, inverse: \PurchaseItem.project)
    var purchases: [PurchaseItem] = []

    @Relationship(deleteRule: .nullify, inverse: \Goal.projects)
    var goals: [Goal] = []

    @Relationship(deleteRule: .nullify, inverse: \Role.projects)
    var roles: [Role] = []

    @Relationship(deleteRule: .nullify, inverse: \LifeArea.projects)
    var areas: [LifeArea] = []

    @Relationship(deleteRule: .cascade, inverse: \Milestone.project)
    var milestones: [Milestone] = []

    @Relationship(deleteRule: .cascade, inverse: \KPI.project)
    var kpis: [KPI] = []

    @Relationship(deleteRule: .cascade, inverse: \RecurringCostItem.project)
    var recurringCosts: [RecurringCostItem] = []

    @Relationship(deleteRule: .cascade, inverse: \Note.project)
    var notes: [Note] = []

    @Relationship(deleteRule: .cascade, inverse: \Resource.project)
    var resources: [Resource] = []

    init(
        name: String,
        detail: String = "",
        symbolName: String = "folder",
        colorToken: PaletteToken = .blue,
        status: ProjectStatus = .active,
        priority: Priority = .normal,
        targetDate: Date? = nil
    ) {
        self.name = name
        self.detail = detail
        self.symbolName = symbolName
        self.colorTokenRaw = colorToken.rawValue
        self.statusRaw = status.rawValue
        self.priorityRaw = priority.rawValue
        self.targetDate = targetDate
    }

    var colorToken: PaletteToken {
        get { PaletteToken(rawValue: colorTokenRaw) ?? .blue }
        set { colorTokenRaw = newValue.rawValue }
    }

    var status: ProjectStatus {
        get { ProjectStatus(rawValue: statusRaw) ?? .active }
        set { statusRaw = newValue.rawValue }
    }

    var priority: Priority {
        get { Priority(rawValue: priorityRaw) ?? .normal }
        set { priorityRaw = newValue.rawValue }
    }

    var momentumState: MomentumState {
        get { MomentumState(rawValue: momentumStateRaw) ?? .dormant }
        set { momentumStateRaw = newValue.rawValue }
    }

    var openTasks: [TaskItem] { tasks.filter { $0.status.isOpen } }
    var completedTasks: [TaskItem] { tasks.filter { $0.status == .completed } }

    /// Share of this project's tasks that are done, 0...1.
    var taskProgress: Double {
        let counted = tasks.filter { $0.status != .archived }
        guard !counted.isEmpty else { return 0 }
        return Double(counted.filter { $0.status == .completed }.count) / Double(counted.count)
    }

    var nextMilestone: Milestone? {
        milestones
            .filter { $0.completedAt == nil }
            .sorted { ($0.targetDate ?? .distantFuture) < ($1.targetDate ?? .distantFuture) }
            .first
    }
}

/// An outcome the user is working toward, as distinct from an action.
@Model
final class Goal {
    var id: UUID = UUID()
    var title: String = ""
    var detail: String = ""
    /// Why this matters. Surfaced during planning to keep the goal honest.
    var motivation: String = ""
    var kindRaw: String = GoalKind.completion.rawValue
    var statusRaw: String = GoalStatus.active.rawValue
    var priorityRaw: Int = Priority.normal.rawValue
    var symbolName: String = "target"
    var colorTokenRaw: String = PaletteToken.lavender.rawValue

    var startDate: Date?
    var targetDate: Date?
    var completedAt: Date?
    var createdAt: Date = Date()

    /// For `.target` and `.frequency` goals.
    var targetValue: Double?
    var currentValue: Double?
    var unit: String = ""
    /// Manual override for goals that cannot be measured with a number.
    var manualProgress: Double?

    var projects: [Project] = []

    @Relationship(deleteRule: .nullify, inverse: \TaskItem.goal)
    var tasks: [TaskItem] = []

    @Relationship(deleteRule: .nullify, inverse: \Role.goals)
    var roles: [Role] = []

    @Relationship(deleteRule: .nullify, inverse: \LifeArea.goals)
    var areas: [LifeArea] = []

    @Relationship(deleteRule: .cascade, inverse: \Milestone.goal)
    var milestones: [Milestone] = []

    @Relationship(deleteRule: .cascade, inverse: \KPI.goal)
    var kpis: [KPI] = []

    init(
        title: String,
        detail: String = "",
        motivation: String = "",
        kind: GoalKind = .completion,
        status: GoalStatus = .active,
        priority: Priority = .normal,
        targetDate: Date? = nil,
        targetValue: Double? = nil,
        unit: String = ""
    ) {
        self.title = title
        self.detail = detail
        self.motivation = motivation
        self.kindRaw = kind.rawValue
        self.statusRaw = status.rawValue
        self.priorityRaw = priority.rawValue
        self.targetDate = targetDate
        self.targetValue = targetValue
        self.unit = unit
    }

    var kind: GoalKind {
        get { GoalKind(rawValue: kindRaw) ?? .completion }
        set { kindRaw = newValue.rawValue }
    }

    var status: GoalStatus {
        get { GoalStatus(rawValue: statusRaw) ?? .active }
        set { statusRaw = newValue.rawValue }
    }

    var priority: Priority {
        get { Priority(rawValue: priorityRaw) ?? .normal }
        set { priorityRaw = newValue.rawValue }
    }

    var colorToken: PaletteToken {
        get { PaletteToken(rawValue: colorTokenRaw) ?? .lavender }
        set { colorTokenRaw = newValue.rawValue }
    }

    /// Progress, 0...1, from the most trustworthy source available: an explicit
    /// override, then a target number, then KPIs, then milestones, then tasks.
    var progress: Double {
        if status == .completed { return 1 }
        if let manualProgress { return Scoring.unit(manualProgress) }

        if let targetValue, targetValue != 0 {
            return Scoring.unit((currentValue ?? 0) / targetValue)
        }
        if !kpis.isEmpty {
            return Scoring.unit(kpis.reduce(0) { $0 + $1.progress } / Double(kpis.count))
        }
        if !milestones.isEmpty {
            let done = milestones.filter { $0.completedAt != nil }.count
            return Scoring.unit(Double(done) / Double(milestones.count))
        }
        let counted = tasks.filter { $0.status != .archived }
        guard !counted.isEmpty else { return 0 }
        return Double(counted.filter { $0.status == .completed }.count) / Double(counted.count)
    }
}

/// A checkpoint worth marking on the way to something bigger.
@Model
final class Milestone {
    var id: UUID = UUID()
    var title: String = ""
    var detail: String = ""
    var targetDate: Date?
    var completedAt: Date?
    var importanceRaw: Int = Priority.normal.rawValue
    var createdAt: Date = Date()
    var sortOrder: Int = 0

    var project: Project?
    var goal: Goal?

    init(
        title: String,
        detail: String = "",
        targetDate: Date? = nil,
        importance: Priority = .normal,
        sortOrder: Int = 0
    ) {
        self.title = title
        self.detail = detail
        self.targetDate = targetDate
        self.importanceRaw = importance.rawValue
        self.sortOrder = sortOrder
    }

    var importance: Priority {
        get { Priority(rawValue: importanceRaw) ?? .normal }
        set { importanceRaw = newValue.rawValue }
    }

    var isComplete: Bool { completedAt != nil }

    var isOverdue: Bool {
        guard !isComplete, let targetDate else { return false }
        return targetDate < Date()
    }
}

/// A number the user is tracking against a target.
@Model
final class KPI {
    var id: UUID = UUID()
    var name: String = ""
    var detail: String = ""
    var unit: String = ""
    var targetValue: Double = 0
    var startValue: Double = 0
    var directionRaw: String = MetricDirection.increase.rawValue
    var cadenceRaw: String = MetricCadence.weekly.rawValue
    var createdAt: Date = Date()
    var sortOrder: Int = 0
    var isActive: Bool = true

    var project: Project?
    var goal: Goal?

    @Relationship(deleteRule: .cascade, inverse: \KPIMeasurement.kpi)
    var measurements: [KPIMeasurement] = []

    init(
        name: String,
        unit: String = "",
        targetValue: Double,
        startValue: Double = 0,
        direction: MetricDirection = .increase,
        cadence: MetricCadence = .weekly,
        sortOrder: Int = 0
    ) {
        self.name = name
        self.unit = unit
        self.targetValue = targetValue
        self.startValue = startValue
        self.directionRaw = direction.rawValue
        self.cadenceRaw = cadence.rawValue
        self.sortOrder = sortOrder
    }

    var direction: MetricDirection {
        get { MetricDirection(rawValue: directionRaw) ?? .increase }
        set { directionRaw = newValue.rawValue }
    }

    var cadence: MetricCadence {
        get { MetricCadence(rawValue: cadenceRaw) ?? .weekly }
        set { cadenceRaw = newValue.rawValue }
    }

    var sortedMeasurements: [KPIMeasurement] {
        measurements.sorted { $0.recordedAt < $1.recordedAt }
    }

    var currentValue: Double {
        sortedMeasurements.last?.value ?? startValue
    }

    /// 0...1, measured from the starting point rather than from zero — moving
    /// bugs from 40 to 20 against a target of 0 is halfway, not nowhere.
    var progress: Double {
        let span = targetValue - startValue
        guard span != 0 else {
            return direction == .increase
                ? (currentValue >= targetValue ? 1 : 0)
                : (currentValue <= targetValue ? 1 : 0)
        }
        return Scoring.unit((currentValue - startValue) / span)
    }

    /// Change since the previous measurement, in the KPI's own units.
    var latestChange: Double? {
        let values = sortedMeasurements
        guard values.count >= 2 else { return nil }
        return values[values.count - 1].value - values[values.count - 2].value
    }

    /// True when the most recent movement went the way the user wants.
    var isMovingWell: Bool? {
        guard let latestChange, latestChange != 0 else { return nil }
        return direction == .increase ? latestChange > 0 : latestChange < 0
    }
}

@Model
final class KPIMeasurement {
    var id: UUID = UUID()
    var value: Double = 0
    var recordedAt: Date = Date()
    var note: String = ""

    var kpi: KPI?

    init(value: Double, recordedAt: Date = Date(), note: String = "") {
        self.value = value
        self.recordedAt = recordedAt
        self.note = note
    }
}
