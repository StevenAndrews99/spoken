import Foundation
import SwiftData
import SpokenKit

/// Everything the Progress screens and the weekly review read from.
///
/// All of it is derived from the activity trail rather than from live task
/// state, so a week's numbers stay stable once the week is over.
@MainActor
struct ProgressService {
    let context: ModelContext
    var calendar: Calendar

    init(context: ModelContext, calendar: Calendar = .current) {
        self.context = context
        self.calendar = calendar
    }

    private var log: ActivityLog { ActivityLog(context: context) }

    // MARK: - Signal ratio

    func signalRatio(in range: Range<Date>) -> SignalRatio {
        let work = log.records(in: range)
            .filter { $0.kind == .taskCompleted || $0.kind == .intentionalTimeLogged }
            .map(\.completedWork)
        return SignalRatioCalculator().ratio(for: work, in: range)
    }

    /// Current week, previous week and a four-week trend.
    func signalRatioTrend(now: Date = Date(), weekStartsOn: Int? = nil) -> SignalRatioTrend {
        let math = DayMath(calendar: calendar, weekStartsOn: weekStartsOn)
        let weeks = math.recentWeeks(count: 4, from: now)
        let ratios = weeks.map { signalRatio(in: $0) }
        return SignalRatioTrend(
            current: ratios.last ?? .empty,
            previous: ratios.count >= 2 ? ratios[ratios.count - 2] : .empty,
            recent: ratios
        )
    }

    // MARK: - Personal wheel

    /// Builds the wheel for a period.
    ///
    /// A task credited to two spokes splits its time between them rather than
    /// counting twice, otherwise a heavily-tagged task would quietly inflate
    /// every area it touches.
    func personalWheel(in range: Range<Date>) -> PersonalWheel {
        let intentions = wheelIntentions()
        let records = log.records(in: range)

        var allocations: [EffortAllocation] = []
        var intentionalEffort: TimeInterval = 0

        for record in records where record.duration > 0 {
            if record.isIntentionalTime {
                intentionalEffort += record.duration
            }
            let spokes = record.spokeIDs
            guard !spokes.isEmpty else { continue }
            let share = record.duration / Double(spokes.count)
            for spoke in spokes {
                allocations.append(EffortAllocation(spokeID: spoke, duration: share))
            }
        }

        return PersonalWheelBuilder().build(
            intentions: intentions,
            allocations: allocations,
            intentionalEffort: intentionalEffort
        )
    }

    /// The colour each role and area was given, so the wheel and its legend
    /// match the chips those same roles wear elsewhere.
    func spokeColors() -> [UUID: PaletteToken] {
        let roles = (try? context.fetch(FetchDescriptor<Role>())) ?? []
        let areas = (try? context.fetch(FetchDescriptor<LifeArea>())) ?? []

        var colors: [UUID: PaletteToken] = [:]
        for role in roles { colors[role.id] = role.colorToken }
        for area in areas { colors[area.id] = area.colorToken }
        return colors
    }

    /// Roles and areas the user chose to keep on their wheel.
    func wheelIntentions() -> [WheelIntention] {
        let roles = (try? context.fetch(FetchDescriptor<Role>())) ?? []
        let areas = (try? context.fetch(FetchDescriptor<LifeArea>())) ?? []

        let roleIntentions = roles
            .filter { $0.isOnWheel && !$0.isArchived }
            .map { WheelIntention(id: $0.id, name: $0.name, kind: .role, weight: $0.intendedWeight) }

        let areaIntentions = areas
            .filter { $0.isOnWheel && !$0.isArchived }
            .map { WheelIntention(id: $0.id, name: $0.name, kind: .area, weight: $0.intendedWeight) }

        return roleIntentions + areaIntentions
    }

    // MARK: - Where the time went

    /// Effort by project, largest first. The honest answer to "where did my
    /// week actually go".
    func timeByProject(in range: Range<Date>) -> [(name: String, token: PaletteToken, duration: TimeInterval)] {
        var totals: [String: (PaletteToken, TimeInterval)] = [:]
        for record in log.records(in: range) where record.duration > 0 {
            let name = record.projectName.isEmpty ? "Unassigned" : record.projectName
            let existing = totals[name] ?? (record.colorToken, 0)
            totals[name] = (existing.0, existing.1 + record.duration)
        }
        return totals
            .map { (name: $0.key, token: $0.value.0, duration: $0.value.1) }
            .sorted { $0.duration > $1.duration }
    }

    func focusMinutes(in range: Range<Date>) -> Double {
        log.records(in: range)
            .filter { $0.kind == .focusSessionCompleted }
            .reduce(0) { $0 + $1.duration } / 60
    }

    func intentionalMinutes(in range: Range<Date>) -> Double {
        log.records(in: range)
            .filter(\.isIntentionalTime)
            .reduce(0) { $0 + $1.duration } / 60
    }

    func experienceEarned(in range: Range<Date>) -> Int {
        log.records(in: range).reduce(0) { $0 + $1.experienceAwarded }
    }

    func count(of kind: ActivityKind, in range: Range<Date>) -> Int {
        log.records(in: range).filter { $0.kind == kind }.count
    }

    // MARK: - Attention checks

    /// Projects that have gone quiet. Surfaced in the weekly review so stalled
    /// work gets a decision rather than drifting.
    func stalledProjects(now: Date = Date()) -> [Project] {
        let projects = (try? context.fetch(FetchDescriptor<Project>())) ?? []
        return projects
            .filter { $0.status.isLive && ($0.momentumState == .stalling || $0.momentumState == .dormant) }
            .sorted { $0.momentumScore < $1.momentumScore }
    }

    /// Work the user keeps pushing. Named plainly, without scolding.
    func repeatedlyPostponed(minimumCount: Int = 3) -> [TaskItem] {
        let tasks = (try? context.fetch(FetchDescriptor<TaskItem>())) ?? []
        return tasks
            .filter { $0.status.isOpen && $0.postponementCount >= minimumCount }
            .sorted { $0.postponementCount > $1.postponementCount }
    }

    /// The uncomfortable one: plenty completed, but the number that matters
    /// has not moved.
    func activityWithoutProgress(in range: Range<Date>) -> [Project] {
        let completions = log.records(in: range).filter { $0.kind == .taskCompleted }
        var byProject: [UUID: Int] = [:]
        for record in completions {
            guard let id = record.projectID else { continue }
            byProject[id, default: 0] += 1
        }

        let projects = (try? context.fetch(FetchDescriptor<Project>())) ?? []
        return projects.filter { project in
            guard let count = byProject[project.id], count >= 5 else { return false }
            guard !project.kpis.isEmpty else { return false }
            // Busy, but nothing measurable moved.
            return project.kpis.allSatisfy { $0.latestChange == nil || $0.isMovingWell == false }
        }
    }
}
