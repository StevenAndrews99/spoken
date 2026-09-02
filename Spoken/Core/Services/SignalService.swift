import Foundation
import SwiftData
import SpokenKit

/// Turns stored tasks into scored tasks.
///
/// This is the only place that knows how a `TaskItem` maps onto the engine's
/// `SignalInput`. Views never score anything themselves; they read the cached
/// score written here. Scoring inside a SwiftUI body would recompute on every
/// redraw and make list ordering jump around under the user's finger.
@MainActor
struct SignalService {
    var engine: SignalEngine

    init(weights: SignalWeights = .default) {
        self.engine = SignalEngine(weights: weights)
    }

    // MARK: - Scoring

    func input(for task: TaskItem, now: Date = Date()) -> SignalInput {
        SignalInput(
            importance: task.importance,
            dueDate: task.dueDate,
            isHardDeadline: task.isHardDeadline,
            estimatedDuration: task.estimatedDuration,
            unlocksCount: task.unlocks.filter { $0.status.isOpen }.count,
            isBlocked: task.isBlocked,
            othersAreWaiting: task.othersAreWaiting || task.status == .waiting,
            postponementCount: task.postponementCount,
            createdAt: task.createdAt,
            project: task.project.map {
                ProjectSignalContext(
                    priority: $0.priority,
                    isActive: $0.status.isLive,
                    targetDate: $0.targetDate
                )
            },
            goal: task.goal.map {
                GoalSignalContext(
                    priority: $0.priority,
                    isActive: $0.status == .active,
                    targetDate: $0.targetDate,
                    progress: $0.progress
                )
            },
            isSomeday: task.isSomeday,
            manualBand: task.manualSignalBand
        )
    }

    func score(_ task: TaskItem, now: Date = Date()) -> SignalScore {
        engine.score(input(for: task, now: now), now: now)
    }

    /// Recomputes and stores a task's score. Called on edit, on completion of
    /// anything it depends on, and once per day at rollover.
    @discardableResult
    func refresh(_ task: TaskItem, now: Date = Date()) -> SignalScore {
        let result = score(task, now: now)
        task.signalScore = result.score
        task.signalBand = result.band
        task.signalUpdatedAt = now
        return result
    }

    /// Rescores every open task. Cheap enough to run at launch and at day
    /// rollover; deadline pressure changes with the calendar, not with edits.
    func refreshAll(in context: ModelContext, now: Date = Date()) {
        let descriptor = FetchDescriptor<TaskItem>()
        guard let tasks = try? context.fetch(descriptor) else { return }
        for task in tasks where task.status.isOpen {
            refresh(task, now: now)
        }
    }

    /// Rescores a task and anything it was blocking, since finishing a
    /// prerequisite can make several other tasks actionable at once.
    func refreshRelated(to task: TaskItem, now: Date = Date()) {
        refresh(task, now: now)
        for dependent in task.unlocks where dependent.status.isOpen {
            refresh(dependent, now: now)
        }
    }

    // MARK: - Today's Signal

    /// The three-to-five things worth doing today.
    func todaysSignal(
        from tasks: [TaskItem],
        availableDuration: TimeInterval? = nil,
        now: Date = Date(),
        calendar: Calendar = .current
    ) -> TodaysSignal {
        let today = calendar.startOfDay(for: now)
        let tomorrow = calendar.date(byAdding: .day, value: 1, to: today) ?? now

        let candidates = tasks
            .filter { $0.status.isOpen && !$0.isSomeday }
            .map { task -> SignalCandidate in
                SignalCandidate(
                    id: task.id,
                    signal: SignalScore(
                        score: task.signalScore,
                        band: task.signalBand,
                        isOverridden: task.manualSignalBand != nil,
                        isBlocked: task.isBlocked
                    ),
                    estimatedDuration: task.estimatedDuration,
                    projectID: task.project?.id,
                    isScheduledToday: task.scheduledStart.map { $0 >= today && $0 < tomorrow } ?? false,
                    isDueTodayOrOverdue: task.dueDate.map { $0 < tomorrow } ?? false,
                    isBlocked: task.isBlocked
                )
            }

        return TodaysSignalSelector().select(from: candidates, availableDuration: availableDuration)
    }

    /// Work that is quietly piling up: low-signal and noise items still open.
    /// The Noise Filter's input.
    func lowSignalWork(from tasks: [TaskItem]) -> [TaskItem] {
        tasks
            .filter { $0.status.isOpen && !$0.isSomeday && $0.signalBand.needsReview }
            .sorted { $0.signalScore < $1.signalScore }
    }

    /// Important work that keeps getting pushed. Worth surfacing gently rather
    /// than letting it rot at the bottom of a list.
    func stalledImportantWork(from tasks: [TaskItem], now: Date = Date()) -> [TaskItem] {
        tasks.filter { task in
            guard task.status.isOpen, task.signalBand >= .high else { return false }
            if task.postponementCount >= 3 { return true }
            let lastTouched = task.lastPostponedAt ?? task.createdAt
            return now.timeIntervalSince(lastTouched) > 14 * 86_400
        }
    }
}
