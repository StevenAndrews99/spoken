import Foundation
import SwiftUI

/// Shared formatting. Centralised so dates and money read the same everywhere,
/// and so every string stays localisable.
enum Format {

    // MARK: - Durations

    /// "45m", "1h 30m", "2h". Used for estimates and time budgets.
    static func duration(_ interval: TimeInterval) -> String {
        let totalMinutes = Int((interval / 60).rounded())
        guard totalMinutes > 0 else { return "0m" }
        let hours = totalMinutes / 60
        let minutes = totalMinutes % 60
        if hours == 0 { return "\(minutes)m" }
        if minutes == 0 { return "\(hours)h" }
        return "\(hours)h \(minutes)m"
    }

    /// Longer form for summaries: "3 hours 20 minutes".
    static func longDuration(_ interval: TimeInterval) -> String {
        let formatter = DateComponentsFormatter()
        formatter.allowedUnits = [.hour, .minute]
        formatter.unitsStyle = .full
        formatter.maximumUnitCount = 2
        return formatter.string(from: max(0, interval)) ?? "0 minutes"
    }

    // MARK: - Dates

    /// How a due date should read in a list: "Today", "Tomorrow", "Fri",
    /// "3 Mar", or "2 days ago" once it has slipped.
    static func relativeDay(_ date: Date, now: Date = Date(), calendar: Calendar = .current) -> String {
        let day = calendar.startOfDay(for: date)
        let today = calendar.startOfDay(for: now)
        let difference = calendar.dateComponents([.day], from: today, to: day).day ?? 0

        switch difference {
        case 0: return "Today"
        case 1: return "Tomorrow"
        case -1: return "Yesterday"
        case 2...6:
            return date.formatted(.dateTime.weekday(.abbreviated))
        case ..<(-1):
            return "\(-difference) days ago"
        default:
            return date.formatted(.dateTime.day().month(.abbreviated))
        }
    }

    static func time(_ date: Date) -> String {
        date.formatted(date: .omitted, time: .shortened)
    }

    /// "7:00 – 8:30 PM"
    static func timeRange(_ start: Date, _ end: Date) -> String {
        "\(time(start)) – \(time(end))"
    }

    static func longDate(_ date: Date) -> String {
        date.formatted(.dateTime.weekday(.wide).day().month(.wide))
    }

    /// "Week of 3 March"
    static func weekLabel(_ weekStart: Date) -> String {
        "Week of \(weekStart.formatted(.dateTime.day().month(.wide)))"
    }

    // MARK: - Money

    static func money(_ amount: Decimal, code: String = "USD") -> String {
        amount.formatted(.currency(code: code).precision(.fractionLength(0...2)))
    }

    /// Whole-dollar form for totals and headline figures.
    static func moneyRounded(_ amount: Decimal, code: String = "USD") -> String {
        amount.formatted(.currency(code: code).precision(.fractionLength(0)))
    }

    // MARK: - Numbers

    static func percent(_ value: Double) -> String {
        "\(Int((value * 100).rounded()))%"
    }

    /// Drops a trailing ".0" so KPI values read as people write them.
    static func metric(_ value: Double, unit: String = "") -> String {
        let text = value == value.rounded()
            ? String(Int(value))
            : String(format: "%.1f", value)
        return unit.isEmpty ? text : "\(text) \(unit)"
    }

    static func signed(_ value: Double, unit: String = "") -> String {
        let prefix = value > 0 ? "+" : ""
        return prefix + metric(value, unit: unit)
    }
}

/// Date helpers that respect the user's chosen week start.
struct DayMath {
    var calendar: Calendar

    init(calendar: Calendar = .current, weekStartsOn: Int? = nil) {
        var calendar = calendar
        if let weekStartsOn, (1...7).contains(weekStartsOn) {
            calendar.firstWeekday = weekStartsOn
        }
        self.calendar = calendar
    }

    func startOfDay(_ date: Date) -> Date { calendar.startOfDay(for: date) }

    func endOfDay(_ date: Date) -> Date {
        calendar.date(byAdding: .day, value: 1, to: startOfDay(date)) ?? date
    }

    func today(_ now: Date = Date()) -> Range<Date> {
        startOfDay(now)..<endOfDay(now)
    }

    func startOfWeek(_ date: Date) -> Date {
        calendar.dateInterval(of: .weekOfYear, for: date)?.start ?? startOfDay(date)
    }

    func week(containing date: Date) -> Range<Date> {
        let start = startOfWeek(date)
        let end = calendar.date(byAdding: .weekOfYear, value: 1, to: start) ?? start
        return start..<end
    }

    func previousWeek(before date: Date) -> Range<Date> {
        let start = calendar.date(byAdding: .weekOfYear, value: -1, to: startOfWeek(date)) ?? date
        let end = calendar.date(byAdding: .weekOfYear, value: 1, to: start) ?? start
        return start..<end
    }

    /// The last `count` complete weeks, oldest first, including the current one.
    func recentWeeks(count: Int, from date: Date = Date()) -> [Range<Date>] {
        guard count > 0 else { return [] }
        let current = startOfWeek(date)
        return (0..<count).reversed().compactMap { offset in
            guard
                let start = calendar.date(byAdding: .weekOfYear, value: -offset, to: current),
                let end = calendar.date(byAdding: .weekOfYear, value: 1, to: start)
            else { return nil }
            return start..<end
        }
    }

    func month(containing date: Date) -> Range<Date> {
        guard let interval = calendar.dateInterval(of: .month, for: date) else {
            return startOfDay(date)..<endOfDay(date)
        }
        return interval.start..<interval.end
    }

    func days(in range: Range<Date>) -> [Date] {
        var days: [Date] = []
        var cursor = startOfDay(range.lowerBound)
        while cursor < range.upperBound, days.count < 400 {
            days.append(cursor)
            guard let next = calendar.date(byAdding: .day, value: 1, to: cursor) else { break }
            cursor = next
        }
        return days
    }

    func isSameDay(_ lhs: Date, _ rhs: Date) -> Bool {
        calendar.isDate(lhs, inSameDayAs: rhs)
    }

    /// The working window for a day, from the user's start and end hour.
    func workingWindow(for date: Date, startHour: Int, endHour: Int) -> Range<Date>? {
        let day = startOfDay(date)
        guard
            let start = calendar.date(byAdding: .hour, value: startHour, to: day),
            let end = calendar.date(byAdding: .hour, value: endHour, to: day),
            end > start
        else { return nil }
        return start..<end
    }
}
