import Foundation
import SwiftData
import SpokenKit

/// Writes the append-only trail everything else is derived from.
///
/// Records carry denormalised copies of the title, project name and signal
/// score at the time. Deleting a project must not rewrite the history of what
/// the user actually did.
@MainActor
struct ActivityLog {
    let context: ModelContext

    init(context: ModelContext) {
        self.context = context
    }

    @discardableResult
    func record(
        _ kind: ActivityKind,
        title: String,
        at date: Date = Date(),
        duration: TimeInterval = 0,
        signalScore: Double = 0,
        signalBand: SignalBand = .noise,
        experience: Int = 0,
        priority: Priority = .normal,
        progressDelta: Double = 0,
        isIntentionalTime: Bool = false,
        task: TaskItem? = nil,
        project: Project? = nil,
        goal: Goal? = nil,
        kpi: KPI? = nil,
        milestone: Milestone? = nil,
        spokeIDs: [UUID] = []
    ) -> ActivityRecord {
        let record = ActivityRecord(kind: kind, title: title, occurredAt: date, duration: duration)
        record.signalScore = signalScore
        record.signalBand = signalBand
        record.experienceAwarded = experience
        record.priority = priority
        record.progressDelta = progressDelta
        record.isIntentionalTime = isIntentionalTime
        record.taskID = task?.id
        record.projectID = project?.id ?? task?.project?.id
        record.goalID = goal?.id ?? task?.goal?.id
        record.kpiID = kpi?.id
        record.milestoneID = milestone?.id
        record.projectName = project?.name ?? task?.project?.name ?? ""
        record.colorToken = project?.colorToken ?? task?.project?.colorToken ?? .slate
        record.spokeIDs = spokeIDs.isEmpty ? (task?.wheelSpokeIDs ?? []) : spokeIDs

        context.insert(record)
        return record
    }

    func records(in range: Range<Date>) -> [ActivityRecord] {
        let lower = range.lowerBound
        let upper = range.upperBound
        let descriptor = FetchDescriptor<ActivityRecord>(
            predicate: #Predicate { $0.occurredAt >= lower && $0.occurredAt < upper },
            sortBy: [SortDescriptor(\.occurredAt, order: .reverse)]
        )
        return (try? context.fetch(descriptor)) ?? []
    }

    func records(since date: Date) -> [ActivityRecord] {
        let descriptor = FetchDescriptor<ActivityRecord>(
            predicate: #Predicate { $0.occurredAt >= date },
            sortBy: [SortDescriptor(\.occurredAt, order: .reverse)]
        )
        return (try? context.fetch(descriptor)) ?? []
    }

    func records(forProject id: UUID, since date: Date) -> [ActivityRecord] {
        // Captured as an optional so the comparison inside #Predicate is
        // optional-to-optional; mixing the two is a SwiftData sharp edge.
        let target: UUID? = id
        let descriptor = FetchDescriptor<ActivityRecord>(
            predicate: #Predicate { $0.projectID == target && $0.occurredAt >= date },
            sortBy: [SortDescriptor(\.occurredAt, order: .reverse)]
        )
        return (try? context.fetch(descriptor)) ?? []
    }

    func recentRecords(limit: Int = 40) -> [ActivityRecord] {
        var descriptor = FetchDescriptor<ActivityRecord>(
            sortBy: [SortDescriptor(\.occurredAt, order: .reverse)]
        )
        descriptor.fetchLimit = limit
        return (try? context.fetch(descriptor)) ?? []
    }
}
