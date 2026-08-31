import Foundation
import SwiftData
import UserNotifications
import SpokenKit

/// Local notifications.
///
/// Everything is scheduled locally — nothing about the user's plans leaves the
/// device. Only the planning prompts are on by default: an app that notifies
/// about everything has become the noise it set out to filter.
@MainActor
@Observable
final class NotificationService {
    enum Access: Equatable {
        case notDetermined
        case denied
        case authorized
        case provisional

        var isAllowed: Bool { self == .authorized || self == .provisional }
    }

    private let center = UNUserNotificationCenter.current()
    private(set) var access: Access = .notDetermined

    /// Prefix used so the app only ever cancels its own requests.
    private static let identifierPrefix = "spoken."

    init() {}

    func refreshAccess() async {
        let settings = await center.notificationSettings()
        access = switch settings.authorizationStatus {
        case .authorized, .ephemeral: .authorized
        case .provisional: .provisional
        case .denied: .denied
        default: .notDetermined
        }
    }

    @discardableResult
    func requestAccess() async -> Access {
        do {
            _ = try await center.requestAuthorization(options: [.alert, .sound, .badge])
        } catch {
            // The status query below reports the real outcome either way.
        }
        await refreshAccess()
        return access
    }

    // MARK: - Scheduling

    /// Rebuilds every scheduled notification from the user's preferences.
    ///
    /// Cancel-then-reschedule rather than incremental updates: a preference
    /// change should never leave an orphaned reminder behind.
    func rescheduleAll(context: ModelContext, now: Date = Date(), calendar: Calendar = .current) async {
        guard access.isAllowed else { return }
        await cancelAll()

        let preferences = (try? context.fetch(FetchDescriptor<NotificationPreference>())) ?? []
        for preference in preferences where preference.isEnabled {
            switch preference.kind {
            case .dailyPlanning, .weeklyPlanning, .weeklyReview:
                await scheduleRecurring(preference)
            case .taskDue:
                await scheduleTaskDueReminders(context: context, now: now)
            case .focusBlockStarting:
                await scheduleFocusBlockReminders(context: context, now: now)
            case .goalDeadlineApproaching:
                await scheduleGoalDeadlines(context: context, now: now, calendar: calendar)
            case .plannedPurchaseDue:
                await schedulePurchaseReminders(context: context, now: now)
            case .staleHighSignalTask, .kpiUpdateDue, .milestoneReached:
                // These fire from app events rather than on a schedule.
                break
            }
        }
    }

    private func scheduleRecurring(_ preference: NotificationPreference) async {
        var components = DateComponents()
        components.hour = preference.hour
        components.minute = preference.minute
        if preference.kind.isWeekly {
            components.weekday = preference.weekday
        }

        let body: String
        switch preference.kind {
        case .dailyPlanning: body = "What are the three things that would make today count?"
        case .weeklyPlanning: body = "A few minutes now makes the week much easier."
        case .weeklyReview: body = "Let's see where your energy went."
        default: body = preference.kind.detail
        }

        await add(
            identifier: "\(Self.identifierPrefix)\(preference.kind.rawValue)",
            title: preference.kind.title,
            body: body,
            trigger: UNCalendarNotificationTrigger(dateMatching: components, repeats: true)
        )
    }

    private func scheduleTaskDueReminders(context: ModelContext, now: Date) async {
        let descriptor = FetchDescriptor<TaskItem>(
            sortBy: [SortDescriptor(\.dueDate)]
        )
        let tasks = ((try? context.fetch(descriptor)) ?? [])
            .filter { $0.status.isOpen && $0.isHardDeadline && !$0.isSomeday }
            .filter { ($0.dueDate ?? .distantPast) > now }
            // iOS caps pending local notifications at 64. Stay well under it and
            // spend the budget on the work that matters most.
            .sorted { $0.signalScore > $1.signalScore }
            .prefix(20)

        for task in tasks {
            guard let due = task.dueDate else { continue }
            await add(
                identifier: "\(Self.identifierPrefix)task.\(task.id.uuidString)",
                title: task.title,
                body: task.project.map { "Due today · \($0.name)" } ?? "Due today",
                trigger: UNCalendarNotificationTrigger(
                    dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: due),
                    repeats: false
                )
            )
        }
    }

    private func scheduleFocusBlockReminders(context: ModelContext, now: Date) async {
        let descriptor = FetchDescriptor<TimeBlock>(sortBy: [SortDescriptor(\.startDate)])
        let blocks = ((try? context.fetch(descriptor)) ?? [])
            .filter { $0.startDate > now && $0.kind == .focus }
            .prefix(15)

        for block in blocks {
            // Five minutes' warning is enough to finish a sentence and switch.
            let fireDate = block.startDate.addingTimeInterval(-5 * 60)
            guard fireDate > now else { continue }
            await add(
                identifier: "\(Self.identifierPrefix)block.\(block.id.uuidString)",
                title: block.title,
                body: "Starting in 5 minutes.",
                trigger: UNCalendarNotificationTrigger(
                    dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: fireDate),
                    repeats: false
                )
            )
        }
    }

    private func scheduleGoalDeadlines(context: ModelContext, now: Date, calendar: Calendar) async {
        let goals = ((try? context.fetch(FetchDescriptor<Goal>())) ?? [])
            .filter { $0.status == .active && ($0.targetDate ?? .distantPast) > now }
            .prefix(10)

        for goal in goals {
            guard let target = goal.targetDate,
                  let fireDate = calendar.date(byAdding: .day, value: -7, to: target),
                  fireDate > now
            else { continue }
            await add(
                identifier: "\(Self.identifierPrefix)goal.\(goal.id.uuidString)",
                title: goal.title,
                body: "A week to your target date. \(Format.percent(goal.progress)) there.",
                trigger: UNCalendarNotificationTrigger(
                    dateMatching: calendar.dateComponents([.year, .month, .day, .hour], from: fireDate),
                    repeats: false
                )
            )
        }
    }

    private func schedulePurchaseReminders(context: ModelContext, now: Date) async {
        let items = ((try? context.fetch(FetchDescriptor<PurchaseItem>())) ?? [])
            .filter { $0.status.isPlanned && ($0.targetPurchaseDate ?? .distantPast) > now }
            .prefix(10)

        for item in items {
            guard let date = item.targetPurchaseDate else { continue }
            await add(
                identifier: "\(Self.identifierPrefix)purchase.\(item.id.uuidString)",
                title: item.name,
                body: "You planned to buy this around now.",
                trigger: UNCalendarNotificationTrigger(
                    dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour], from: date),
                    repeats: false
                )
            )
        }
    }

    /// One-off congratulation, fired from the app rather than scheduled.
    func celebrateMilestone(named title: String) async {
        guard access.isAllowed else { return }
        await add(
            identifier: "\(Self.identifierPrefix)milestone.\(UUID().uuidString)",
            title: "Milestone reached",
            body: title,
            trigger: UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)
        )
    }

    // MARK: - Plumbing

    private func add(identifier: String, title: String, body: String, trigger: UNNotificationTrigger) async {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default

        let request = UNNotificationRequest(identifier: identifier, content: content, trigger: trigger)
        do {
            try await center.add(request)
        } catch {
            // A rejected request must never take down a save or a navigation.
            // The user's data is unaffected; the reminder simply does not fire.
        }
    }

    func cancelAll() async {
        let pending = await center.pendingNotificationRequests()
        let identifiers = pending
            .map(\.identifier)
            .filter { $0.hasPrefix(Self.identifierPrefix) }
        center.removePendingNotificationRequests(withIdentifiers: identifiers)
    }

    func cancel(taskID: UUID) {
        center.removePendingNotificationRequests(
            withIdentifiers: ["\(Self.identifierPrefix)task.\(taskID.uuidString)"]
        )
    }

    /// Creates the default set of preferences on first run.
    static func seedPreferences(in context: ModelContext) {
        let existing = (try? context.fetch(FetchDescriptor<NotificationPreference>())) ?? []
        let known = Set(existing.map(\.kindRaw))

        for kind in NotificationKind.allCases where !known.contains(kind.rawValue) {
            let preference = NotificationPreference(
                kind: kind,
                isEnabled: kind.isOnByDefault,
                hour: kind == .weeklyReview ? 17 : 8,
                minute: 0,
                weekday: kind == .weeklyReview ? 7 : 1
            )
            context.insert(preference)
        }
    }
}
