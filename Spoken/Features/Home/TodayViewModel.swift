import Foundation
import SwiftData
import SwiftUI
import SpokenKit

/// Everything the Today screen shows, computed once per refresh.
///
/// The view owns none of this arithmetic. Selecting today's signal, working out
/// remaining capacity and building the wheel are all too expensive to sit in a
/// SwiftUI body, where they would run on every redraw and make the list reorder
/// under the user's finger.
@MainActor
@Observable
final class TodayViewModel {
    private(set) var signal: TodaysSignal = TodaysSignal(picks: [], totalEstimatedDuration: 0)
    private(set) var picks: [TaskItem] = []
    private(set) var capacity: CapacityReport?
    private(set) var overdue: [TaskItem] = []
    private(set) var scheduledBlocks: [TimeBlock] = []
    private(set) var activeProjects: [Project] = []
    private(set) var upcomingDeadlines: [TaskItem] = []
    private(set) var lowSignalCount: Int = 0
    private(set) var inboxCount: Int = 0
    private(set) var wheel: PersonalWheel = PersonalWheel(spokes: [], trackedEffort: 0)
    private(set) var spokeColors: [UUID: PaletteToken] = [:]
    private(set) var plan: DailyPlan?
    private(set) var experience: ExperienceProfile = ExperienceProfile(totalExperience: 0)
    private(set) var streak: Int = 0
    private(set) var mascotMessage: String?

    private var context: ModelContext?
    private var calendarService: CalendarService?

    func configure(context: ModelContext, calendar: CalendarService) {
        self.context = context
        self.calendarService = calendar
    }

    func refresh(now: Date = Date()) {
        guard let context else { return }
        let calendar = Calendar.current
        let math = DayMath(calendar: calendar)
        let today = math.today(now)

        let profile = AppBootstrap(context: context).ensureProfile()
        let signalService = SignalService(weights: profile.signalWeights)

        let allTasks = (try? context.fetch(FetchDescriptor<TaskItem>())) ?? []
        let openTasks = allTasks.filter { $0.status.isOpen }

        // Capacity first: how much of the day is genuinely free decides how much
        // work it is reasonable to propose.
        let external = calendarService?.busyBlocks(in: today) ?? []
        let planning = PlanningService(context: context, calendar: calendar)
        let scheduledToday = openTasks.filter { task in
            guard let start = task.scheduledStart else { return false }
            return today.contains(start)
        }
        let report = planning.capacity(
            for: now,
            plannedDurations: scheduledToday.map(\.effectiveDuration),
            externalBusy: external,
            workingHours: profile.workingDayStartHour...profile.workingDayEndHour
        )
        capacity = report

        let selection = signalService.todaysSignal(
            from: openTasks,
            availableDuration: report.availableDuration,
            now: now,
            calendar: calendar
        )
        signal = selection

        let byID = Dictionary(uniqueKeysWithValues: allTasks.map { ($0.id, $0) })
        picks = selection.picks.compactMap { byID[$0.id] }

        overdue = openTasks
            .filter(\.isOverdue)
            .sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }

        upcomingDeadlines = openTasks
            .filter { task in
                guard let due = task.dueDate else { return false }
                return due >= today.upperBound && due < now.addingTimeInterval(7 * 86_400)
            }
            .sorted { ($0.dueDate ?? .distantFuture) < ($1.dueDate ?? .distantFuture) }
            .prefix(4)
            .map { $0 }

        lowSignalCount = signalService.lowSignalWork(from: openTasks).count
        inboxCount = ((try? context.fetch(FetchDescriptor<CaptureItem>())) ?? [])
            .filter { !$0.isProcessed }.count

        let blockDescriptor = FetchDescriptor<TimeBlock>(sortBy: [SortDescriptor(\.startDate)])
        scheduledBlocks = ((try? context.fetch(blockDescriptor)) ?? [])
            .filter { today.contains($0.startDate) }

        activeProjects = ((try? context.fetch(FetchDescriptor<Project>())) ?? [])
            .filter { $0.status.isLive }
            .sorted { $0.momentumScore > $1.momentumScore }

        let progress = ProgressService(context: context, calendar: calendar)
        wheel = progress.personalWheel(in: math.week(containing: now))
        spokeColors = progress.spokeColors()

        plan = planning.dailyPlan(for: now)

        let gamification = GamificationService(context: context, calendar: calendar).profile()
        experience = gamification.experience
        streak = gamification.currentStreak

        mascotMessage = buildMascotMessage(now: now)
    }

    var greeting: String {
        let hour = Calendar.current.component(.hour, from: Date())
        switch hour {
        case 0..<5: return "Still up"
        case 5..<12: return "Good morning"
        case 12..<17: return "Good afternoon"
        case 17..<22: return "Good evening"
        default: return "Good evening"
        }
    }

    var todayProgress: Double {
        guard !picks.isEmpty else { return 0 }
        return Double(picks.filter(\.isComplete).count) / Double(picks.count)
    }

    /// One line, at most, and only when there is something worth saying.
    ///
    /// The mascot stays quiet on an ordinary day. A guide that comments on
    /// everything stops being read.
    private func buildMascotMessage(now: Date) -> String? {
        if let capacity, capacity.isOvercommitted {
            return "Today's looking full — \(Format.duration(capacity.plannedDuration)) planned against \(Format.duration(capacity.availableDuration)) free."
        }
        if overdue.count >= 3 {
            return "A few things have slipped past their date. Worth a quick pass."
        }
        if picks.isEmpty {
            return inboxCount > 0
                ? "Nothing planned yet. There are \(inboxCount) things waiting in your inbox."
                : "Nothing pressing today. That's allowed."
        }
        let strong = picks.filter { $0.signalBand >= .high }.count
        if strong >= 3 {
            return "\(strong) strong signals today."
        }
        if streak >= 5 {
            return "\(streak) days running. Nice rhythm."
        }
        return nil
    }
}
