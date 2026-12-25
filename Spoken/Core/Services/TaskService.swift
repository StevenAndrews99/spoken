import Foundation
import SwiftData
import SpokenKit

/// What happened when a task was completed, so the view can respond once.
struct TaskCompletionOutcome: Equatable {
    var award: ExperienceAward
    var band: SignalBand
    var didRecur: Bool
    var milestoneReached: String?
}

/// The orchestrator for everything that happens to a task.
///
/// Completing a task is not a one-line state change: it logs activity, awards
/// experience, unblocks dependents, moves project momentum, advances a
/// recurrence and may complete a milestone. Keeping that sequence here means no
/// view has to remember it, and it is the same whether completion came from a
/// list, a focus session, a widget or a Shortcut.
@MainActor
struct TaskService {
    let context: ModelContext
    var signal: SignalService
    var calendar: Calendar

    init(context: ModelContext, signal: SignalService = SignalService(), calendar: Calendar = .current) {
        self.context = context
        self.signal = signal
        self.calendar = calendar
    }

    private var log: ActivityLog { ActivityLog(context: context) }
    private var gamification: GamificationService {
        GamificationService(context: context, calendar: calendar)
    }

    // MARK: - Creation

    @discardableResult
    func create(
        title: String,
        detail: String = "",
        project: Project? = nil,
        goal: Goal? = nil,
        status: TaskStatus = .inbox,
        importance: Priority = .normal,
        dueDate: Date? = nil,
        estimatedDuration: TimeInterval? = nil,
        now: Date = Date()
    ) -> TaskItem {
        let task = TaskItem(
            title: title,
            detail: detail,
            status: status,
            importance: importance,
            dueDate: dueDate,
            estimatedDuration: estimatedDuration
        )
        task.createdAt = now
        task.project = project
        task.goal = goal
        // Inherit the parent's roles and areas so effort is credited without
        // the user having to tag every task by hand.
        if let project {
            task.roles = project.roles
            task.areas = project.areas
        }
        context.insert(task)
        signal.refresh(task, now: now)
        return task
    }

    // MARK: - Completion

    @discardableResult
    func complete(_ task: TaskItem, at date: Date = Date(), actualDuration: TimeInterval? = nil) -> TaskCompletionOutcome {
        task.status = .completed
        task.completedAt = date
        if let actualDuration { task.actualDuration = actualDuration }

        // Score at the moment of completion, before recurrence moves the dates.
        let band = task.signalBand
        let scoreAtCompletion = task.signalScore

        let award = gamification.award(
            .taskCompleted(gamification.completion(for: task, at: date)),
            at: date
        )

        log.record(
            .taskCompleted,
            title: task.title,
            at: date,
            duration: task.actualDuration ?? task.effectiveDuration,
            signalScore: scoreAtCompletion,
            signalBand: band,
            experience: award.amount,
            task: task
        )

        // Anything this was holding up may now be actionable.
        for dependent in task.unlocks where dependent.status.isOpen {
            signal.refresh(dependent, now: date)
        }

        let milestone = completeMilestoneIfFinished(for: task, at: date)
        let didRecur = advanceRecurrence(task, from: date)

        if let project = task.project {
            MomentumService(context: context).refresh(project, now: date)
        }
        gamification.refreshStreak(now: date)

        return TaskCompletionOutcome(
            award: award,
            band: band,
            didRecur: didRecur,
            milestoneReached: milestone
        )
    }

    func reopen(_ task: TaskItem, at date: Date = Date()) {
        task.status = .active
        task.completedAt = nil
        signal.refreshRelated(to: task, now: date)
    }

    // MARK: - Scheduling

    /// Pushes a task to a new date and remembers that it was pushed.
    ///
    /// The count feeds the staleness factor, which is how repeatedly-deferred
    /// work climbs back up rather than quietly sinking.
    func postpone(_ task: TaskItem, to date: Date?, now: Date = Date()) {
        task.postponementCount += 1
        task.lastPostponedAt = now
        task.dueDate = date
        if let date, let start = task.scheduledStart {
            let duration = task.scheduledEnd?.timeIntervalSince(start) ?? task.effectiveDuration
            task.scheduledStart = date
            task.scheduledEnd = date.addingTimeInterval(duration)
        }
        signal.refresh(task, now: now)
        log.record(.taskPostponed, title: task.title, at: now, signalScore: task.signalScore, signalBand: task.signalBand, task: task)
    }

    func schedule(_ task: TaskItem, start: Date, duration: TimeInterval? = nil, now: Date = Date()) {
        let length = duration ?? task.effectiveDuration
        task.scheduledStart = start
        task.scheduledEnd = start.addingTimeInterval(length)
        task.plannedForDate = calendar.startOfDay(for: start)
        if task.status == .inbox { task.status = .active }
        signal.refresh(task, now: now)
    }

    func unschedule(_ task: TaskItem, now: Date = Date()) {
        task.scheduledStart = nil
        task.scheduledEnd = nil
        signal.refresh(task, now: now)
    }

    /// Sends a task to Someday. Not a deletion and not a judgement — it stops
    /// competing for attention until the user asks for it back.
    func moveToSomeday(_ task: TaskItem, now: Date = Date()) {
        task.isSomeday = true
        task.dueDate = nil
        task.scheduledStart = nil
        task.scheduledEnd = nil
        signal.refresh(task, now: now)
    }

    func restoreFromSomeday(_ task: TaskItem, now: Date = Date()) {
        task.isSomeday = false
        if task.status == .archived { task.status = .active }
        signal.refresh(task, now: now)
    }

    func archive(_ task: TaskItem, at date: Date = Date()) {
        task.status = .archived
        task.archivedAt = date
    }

    func delete(_ task: TaskItem) {
        // Detach from both sides of the dependency graph first so the tasks it
        // was blocking become actionable rather than pointing at nothing.
        for dependent in task.unlocks {
            dependent.blockedBy.removeAll { $0.id == task.id }
            signal.refresh(dependent)
        }
        task.unlocks.removeAll()
        task.blockedBy.removeAll()
        context.delete(task)
    }

    // MARK: - Dependencies

    /// Declares that `task` cannot start until `prerequisite` is done.
    ///
    /// Refuses to create a cycle: two tasks that each wait for the other would
    /// leave both permanently blocked and unreachable.
    @discardableResult
    func addDependency(_ task: TaskItem, dependsOn prerequisite: TaskItem) -> Bool {
        guard task.id != prerequisite.id else { return false }
        guard !wouldCreateCycle(task: task, prerequisite: prerequisite) else { return false }
        guard !task.blockedBy.contains(where: { $0.id == prerequisite.id }) else { return true }

        task.blockedBy.append(prerequisite)
        signal.refresh(task)
        signal.refresh(prerequisite)
        return true
    }

    func removeDependency(_ task: TaskItem, dependsOn prerequisite: TaskItem) {
        task.blockedBy.removeAll { $0.id == prerequisite.id }
        signal.refresh(task)
        signal.refresh(prerequisite)
    }

    private func wouldCreateCycle(task: TaskItem, prerequisite: TaskItem) -> Bool {
        var seen: Set<UUID> = []
        var queue = [prerequisite]
        while let current = queue.popLast() {
            if current.id == task.id { return true }
            guard seen.insert(current.id).inserted else { continue }
            queue.append(contentsOf: current.blockedBy)
        }
        return false
    }

    // MARK: - Recurrence

    /// Moves a repeating task to its next occurrence instead of closing it.
    ///
    /// The completion is already in the activity log, so history survives while
    /// the task list stays free of hundreds of finished copies.
    @discardableResult
    private func advanceRecurrence(_ task: TaskItem, from date: Date) -> Bool {
        guard let rule = task.recurrenceRule, rule.isValid else { return false }
        let anchor = task.recurrenceStartDate ?? task.dueDate ?? task.createdAt
        let calculator = RecurrenceCalculator(calendar: calendar)

        guard let next = calculator.nextOccurrence(
            of: rule,
            start: anchor,
            after: task.dueDate ?? date,
            completedAt: date
        ) else { return false }

        let previousDue = task.dueDate
        task.status = .active
        task.completedAt = nil
        task.dueDate = next
        task.postponementCount = 0
        task.actualDuration = nil

        if let start = task.scheduledStart, let previousDue {
            // Keep the time of day, move the date by the same shift.
            let shift = next.timeIntervalSince(previousDue)
            task.scheduledStart = start.addingTimeInterval(shift)
            task.scheduledEnd = task.scheduledEnd?.addingTimeInterval(shift)
        } else {
            task.scheduledStart = nil
            task.scheduledEnd = nil
        }

        for subtask in task.subtasks {
            subtask.isComplete = false
            subtask.completedAt = nil
        }

        signal.refresh(task, now: date)
        return true
    }

    // MARK: - Milestones

    /// Completes a milestone when the last task standing between the user and
    /// it is done.
    private func completeMilestoneIfFinished(for task: TaskItem, at date: Date) -> String? {
        guard let project = task.project,
              let milestone = project.nextMilestone,
              let targetDate = milestone.targetDate
        else { return nil }

        let relevant = project.tasks.filter { candidate in
            guard let due = candidate.dueDate else { return false }
            return due <= targetDate && candidate.status != .archived
        }
        guard !relevant.isEmpty, relevant.allSatisfy({ $0.status == .completed }) else { return nil }

        milestone.completedAt = date
        let award = GamificationService(context: context, calendar: calendar)
            .award(.milestoneReached(importance: milestone.importance), at: date)

        log.record(
            .milestoneReached,
            title: milestone.title,
            at: date,
            experience: award.amount,
            priority: milestone.importance,
            project: project,
            milestone: milestone
        )
        return milestone.title
    }
}
