import Foundation
import SwiftData
import SpokenKit

/// Reads a project's activity trail and works out whether it is actually moving.
@MainActor
struct MomentumService {
    let context: ModelContext
    var engine: MomentumEngine
    var windowDays: Int

    init(context: ModelContext, engine: MomentumEngine = MomentumEngine(), windowDays: Int = 14) {
        self.context = context
        self.engine = engine
        self.windowDays = windowDays
    }

    func evaluate(_ project: Project, now: Date = Date()) -> MomentumResult {
        // Two windows are needed for the trend, so look back twice as far.
        let cutoff = now.addingTimeInterval(-Double(windowDays) * 2 * 86_400)
        let records = ActivityLog(context: context).records(forProject: project.id, since: cutoff)

        let input = MomentumInput(
            events: records.compactMap(event(from:)),
            windowDays: windowDays,
            stalledTaskCount: stalledTaskCount(in: project, now: now),
            targetDate: project.targetDate
        )
        return engine.evaluate(input, now: now)
    }

    /// Recomputes and caches momentum so lists do not recompute a rolling
    /// window per row.
    @discardableResult
    func refresh(_ project: Project, now: Date = Date()) -> MomentumResult {
        let result = evaluate(project, now: now)
        project.momentumScore = result.score
        project.momentumState = result.state
        project.momentumUpdatedAt = now
        return result
    }

    func refreshAll(now: Date = Date()) {
        let descriptor = FetchDescriptor<Project>()
        guard let projects = try? context.fetch(descriptor) else { return }
        for project in projects where project.status.isOpen {
            refresh(project, now: now)
        }
    }

    private func event(from record: ActivityRecord) -> MomentumEvent? {
        let kind: MomentumEvent.Kind?
        switch record.kind {
        case .taskCompleted:
            kind = .taskCompleted(signalScore: record.signalScore)
        case .milestoneReached:
            kind = .milestoneReached(importance: record.priority)
        case .kpiRecorded:
            // Only movement in the right direction counts as momentum.
            kind = record.progressDelta > 0 ? .kpiProgressed(normalizedDelta: record.progressDelta) : nil
        case .focusSessionCompleted:
            kind = .focusSession(minutes: record.duration / 60)
        default:
            kind = nil
        }
        guard let kind else { return nil }
        return MomentumEvent(date: record.occurredAt, kind: kind)
    }

    /// Important work sitting untouched. This is what separates "quiet because
    /// it is finished" from "quiet because it is stuck".
    private func stalledTaskCount(in project: Project, now: Date) -> Int {
        project.tasks.filter { task in
            guard task.status.isOpen, task.signalBand >= .high else { return false }
            let lastTouched = task.lastPostponedAt ?? task.createdAt
            return now.timeIntervalSince(lastTouched) > 14 * 86_400
        }.count
    }
}
