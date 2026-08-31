import Foundation
import SwiftData
import SpokenKit

/// Daily plans, weekly plans, weekly reviews, and the capacity arithmetic that
/// keeps them honest.
@MainActor
struct PlanningService {
    let context: ModelContext
    var calendar: Calendar
    var weekStartsOn: Int?

    init(context: ModelContext, calendar: Calendar = .current, weekStartsOn: Int? = nil) {
        self.context = context
        self.calendar = calendar
        self.weekStartsOn = weekStartsOn
    }

    private var math: DayMath { DayMath(calendar: calendar, weekStartsOn: weekStartsOn) }
    private var log: ActivityLog { ActivityLog(context: context) }

    // MARK: - Daily plan

    func dailyPlan(for date: Date, createIfMissing: Bool = false) -> DailyPlan? {
        let day = calendar.startOfDay(for: date)
        let next = calendar.date(byAdding: .day, value: 1, to: day) ?? day
        let descriptor = FetchDescriptor<DailyPlan>(
            predicate: #Predicate { $0.date >= day && $0.date < next }
        )
        if let existing = try? context.fetch(descriptor).first { return existing }
        guard createIfMissing else { return nil }

        let plan = DailyPlan(date: day)
        context.insert(plan)
        return plan
    }

    /// Records the Big 3 and marks the plan done.
    @discardableResult
    func completeDailyPlan(_ plan: DailyPlan, at date: Date = Date()) -> ExperienceAward {
        plan.completedAt = date
        // Remember what each task was planned for, so "done when I said I
        // would" can be told apart from "done eventually".
        for entry in plan.entries {
            entry.task?.plannedForDate = plan.date
        }
        let award = GamificationService(context: context, calendar: calendar)
            .award(.dailyPlanCompleted, at: date)
        log.record(.dailyPlanCompleted, title: "Planned the day", at: date, experience: award.amount)
        return award
    }

    func setBigThree(_ tasks: [TaskItem], on plan: DailyPlan) {
        plan.entries.removeAll { $0.slot == .bigThree }
        for (index, task) in tasks.prefix(3).enumerated() {
            let entry = DailyPlanEntry(slot: .bigThree, sortOrder: index, task: task)
            entry.plan = plan
            plan.entries.append(entry)
        }
    }

    /// Marks a day as deliberately set aside. Protects the streak and keeps the
    /// day out of the Signal Ratio.
    func markIntentionalRestDay(_ plan: DailyPlan, at date: Date = Date()) {
        plan.isIntentionalRestDay = true
        plan.completedAt = date
        log.record(
            .intentionalTimeLogged,
            title: "Rest day",
            at: plan.date,
            isIntentionalTime: true
        )
        GamificationService(context: context, calendar: calendar).refreshStreak(now: date)
    }

    // MARK: - Weekly plan

    func weeklyPlan(for date: Date, createIfMissing: Bool = false) -> WeeklyPlan? {
        let start = math.startOfWeek(date)
        let end = calendar.date(byAdding: .weekOfYear, value: 1, to: start) ?? start
        let descriptor = FetchDescriptor<WeeklyPlan>(
            predicate: #Predicate { $0.weekStart >= start && $0.weekStart < end }
        )
        if let existing = try? context.fetch(descriptor).first { return existing }
        guard createIfMissing else { return nil }

        let plan = WeeklyPlan(weekStart: start)
        context.insert(plan)
        return plan
    }

    @discardableResult
    func completeWeeklyPlan(_ plan: WeeklyPlan, at date: Date = Date()) -> ExperienceAward {
        plan.completedAt = date
        let award = GamificationService(context: context, calendar: calendar)
            .award(.weeklyPlanCompleted, at: date)
        log.record(.weeklyPlanCompleted, title: "Planned the week", at: date, experience: award.amount)
        return award
    }

    // MARK: - Capacity

    /// How much of a day is genuinely free, given the calendar and the user's
    /// working window.
    func capacity(
        for date: Date,
        plannedDurations: [TimeInterval],
        externalBusy: [BusyBlock] = [],
        workingHours: ClosedRange<Int> = 9...18
    ) -> CapacityReport {
        let day = calendar.startOfDay(for: date)
        let next = calendar.date(byAdding: .day, value: 1, to: day) ?? day

        let descriptor = FetchDescriptor<TimeBlock>(
            predicate: #Predicate { $0.startDate >= day && $0.startDate < next }
        )
        let blocks = ((try? context.fetch(descriptor)) ?? []).map {
            BusyBlock(start: $0.startDate, end: $0.endDate, isIntentionalTime: $0.isIntentionalTime)
        }

        guard let window = math.workingWindow(
            for: date,
            startHour: workingHours.lowerBound,
            endHour: workingHours.upperBound
        ) else {
            return CapacityReport(plannedDuration: 0, committedDuration: 0, availableDuration: 0, windowDuration: 0)
        }

        return CapacityPlanner().report(
            plannedDurations: plannedDurations,
            busy: blocks + externalBusy,
            windows: [WorkingWindow(start: window.lowerBound, end: window.upperBound)]
        )
    }

    /// The same arithmetic across a whole week, for weekly planning.
    func weeklyCapacity(
        for date: Date,
        plannedDurations: [TimeInterval],
        externalBusy: [BusyBlock] = [],
        workingHours: ClosedRange<Int> = 9...18
    ) -> CapacityReport {
        let week = math.week(containing: date)
        let days = math.days(in: week)

        let windows = days.compactMap { day -> WorkingWindow? in
            guard let window = math.workingWindow(
                for: day,
                startHour: workingHours.lowerBound,
                endHour: workingHours.upperBound
            ) else { return nil }
            return WorkingWindow(start: window.lowerBound, end: window.upperBound)
        }

        let lower = week.lowerBound
        let upper = week.upperBound
        let descriptor = FetchDescriptor<TimeBlock>(
            predicate: #Predicate { $0.startDate >= lower && $0.startDate < upper }
        )
        let blocks = ((try? context.fetch(descriptor)) ?? []).map {
            BusyBlock(start: $0.startDate, end: $0.endDate, isIntentionalTime: $0.isIntentionalTime)
        }

        return CapacityPlanner().report(
            plannedDurations: plannedDurations,
            busy: blocks + externalBusy,
            windows: windows
        )
    }

    // MARK: - Weekly review

    func weeklyReview(for date: Date, createIfMissing: Bool = false) -> WeeklyReview? {
        let start = math.startOfWeek(date)
        let end = calendar.date(byAdding: .weekOfYear, value: 1, to: start) ?? start
        let descriptor = FetchDescriptor<WeeklyReview>(
            predicate: #Predicate { $0.weekStart >= start && $0.weekStart < end }
        )
        if let existing = try? context.fetch(descriptor).first { return existing }
        guard createIfMissing else { return nil }

        let review = WeeklyReview(weekStart: start)
        review.snapshot = snapshot(forWeekContaining: date)
        context.insert(review)
        return review
    }

    /// Freezes the week's numbers so the review still reads correctly months
    /// later, after the underlying tasks have moved on.
    func snapshot(forWeekContaining date: Date) -> WeeklyReviewSnapshot {
        let week = math.week(containing: date)
        let progress = ProgressService(context: context, calendar: calendar)
        let records = log.records(in: week)
        let completions = records.filter { $0.kind == .taskCompleted }

        var snapshot = WeeklyReviewSnapshot()
        let ratio = progress.signalRatio(in: week)
        snapshot.signalRatio = ratio.value
        snapshot.meaningfulTasksCompleted = completions.filter { $0.signalBand.isMeaningful }.count
        snapshot.lowSignalTasksCompleted = completions.filter { !$0.signalBand.isMeaningful }.count
        snapshot.tasksCompleted = completions.count
        snapshot.focusMinutes = progress.focusMinutes(in: week)
        snapshot.intentionalMinutes = progress.intentionalMinutes(in: week)
        snapshot.milestonesReached = progress.count(of: .milestoneReached, in: week)
        snapshot.goalsProgressed = Set(records.compactMap(\.goalID)).count
        snapshot.projectsProgressed = Set(records.compactMap(\.projectID)).count
        snapshot.habitsCompleted = progress.count(of: .habitCompleted, in: week)
        snapshot.purchasesMade = progress.count(of: .purchaseMade, in: week)
        snapshot.experienceEarned = progress.experienceEarned(in: week)

        let wheel = progress.personalWheel(in: week)
        snapshot.wheelAlignment = wheel.alignmentScore
        snapshot.mostNeglectedSpoke = wheel.mostNeglected?.name
        snapshot.stalledProjectNames = progress.stalledProjects().prefix(5).map(\.name)
        snapshot.repeatedlyPostponedTitles = progress.repeatedlyPostponed().prefix(5).map(\.title)

        if let plan = weeklyPlan(for: date) {
            snapshot.tasksPlanned = plan.entries.count
        }
        return snapshot
    }

    @discardableResult
    func completeWeeklyReview(_ review: WeeklyReview, at date: Date = Date()) -> ExperienceAward {
        review.completedAt = date
        review.snapshot = snapshot(forWeekContaining: review.weekStart)
        let award = GamificationService(context: context, calendar: calendar)
            .award(.weeklyReviewCompleted, at: date)
        log.record(.weeklyReviewCompleted, title: "Reviewed the week", at: date, experience: award.amount)
        return award
    }

    func setAnswer(_ text: String, for prompt: ReviewPrompt, on review: WeeklyReview) {
        if let existing = review.answer(for: prompt) {
            existing.text = text
            return
        }
        let answer = ReviewAnswer(prompt: prompt, text: text)
        answer.review = review
        review.answers.append(answer)
    }
}
