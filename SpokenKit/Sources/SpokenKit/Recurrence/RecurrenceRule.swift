import Foundation

public enum RecurrenceFrequency: Int, Codable, CaseIterable, Sendable {
    case daily = 0
    case weekly = 1
    case monthly = 2
    case yearly = 3

    public var title: String {
        switch self {
        case .daily: return "Daily"
        case .weekly: return "Weekly"
        case .monthly: return "Monthly"
        case .yearly: return "Yearly"
        }
    }
}

/// How a repeating task schedules its next occurrence.
public enum RecurrenceAnchor: Int, Codable, CaseIterable, Sendable {
    /// Fixed schedule: the 1st of every month, whether or not you did it.
    case schedule = 0
    /// Relative to completion: three days after you last watered the plants.
    /// The right model for habits, and the wrong one for rent.
    case completion = 1

    public var title: String {
        switch self {
        case .schedule: return "On a fixed schedule"
        case .completion: return "After it's completed"
        }
    }
}

/// A repeat rule, kept deliberately smaller than the full iCalendar spec.
///
/// Everything here is expressible in one sentence a person would actually say.
/// Anything more exotic belongs in a calendar app.
public struct RecurrenceRule: Sendable, Equatable, Codable {
    public var frequency: RecurrenceFrequency
    /// Every N days/weeks/months/years. Must be at least 1.
    public var interval: Int
    /// For weekly rules: which weekdays, using `Calendar`'s 1 = Sunday.
    /// Empty means "the same weekday as the start date".
    public var weekdays: Set<Int>
    /// For monthly rules: which day of the month. Clamped to the last day for
    /// short months, so "the 31st" still fires in February.
    public var dayOfMonth: Int?
    public var anchor: RecurrenceAnchor
    public var endDate: Date?
    public var occurrenceLimit: Int?

    public init(
        frequency: RecurrenceFrequency,
        interval: Int = 1,
        weekdays: Set<Int> = [],
        dayOfMonth: Int? = nil,
        anchor: RecurrenceAnchor = .schedule,
        endDate: Date? = nil,
        occurrenceLimit: Int? = nil
    ) {
        self.frequency = frequency
        self.interval = max(1, interval)
        self.weekdays = weekdays.filter { (1...7).contains($0) }
        self.dayOfMonth = dayOfMonth.map { min(31, max(1, $0)) }
        self.anchor = anchor
        self.endDate = endDate
        self.occurrenceLimit = occurrenceLimit
    }

    public var isValid: Bool {
        if interval < 1 { return false }
        if frequency == .weekly, !weekdays.isEmpty, weekdays.contains(where: { !(1...7).contains($0) }) {
            return false
        }
        if let limit = occurrenceLimit, limit < 1 { return false }
        return true
    }

    public var summary: String {
        let every = interval == 1 ? "" : " \(interval)"
        switch frequency {
        case .daily: return interval == 1 ? "Every day" : "Every\(every) days"
        case .weekly:
            if weekdays.isEmpty { return interval == 1 ? "Every week" : "Every\(every) weeks" }
            let names = weekdays.sorted().compactMap { Self.weekdayName($0) }.joined(separator: ", ")
            return interval == 1 ? "Every \(names)" : "Every\(every) weeks on \(names)"
        case .monthly: return interval == 1 ? "Every month" : "Every\(every) months"
        case .yearly: return interval == 1 ? "Every year" : "Every\(every) years"
        }
    }

    /// Localised short weekday name, for rules and reminder pickers.
    public static func weekdayName(_ weekday: Int) -> String? {
        let symbols = Calendar(identifier: .gregorian).shortWeekdaySymbols
        guard (1...7).contains(weekday), symbols.count == 7 else { return nil }
        return symbols[weekday - 1]
    }
}

/// Works out when a repeating task next comes due.
///
/// Implemented by walking forward a day at a time and asking "does this date
/// match?". Slower than closed-form date arithmetic and far harder to get
/// wrong — month lengths, leap years and DST all fall out of `Calendar`.
public struct RecurrenceCalculator: Sendable {
    /// Safety bound so a malformed rule cannot spin forever.
    private static let searchLimitDays = 366 * 5

    public var calendar: Calendar

    public init(calendar: Calendar = .current) {
        self.calendar = calendar
    }

    /// The next occurrence strictly after `date`.
    ///
    /// - Parameters:
    ///   - start: the rule's anchor date, which fixes weekday/day-of-month
    ///     defaults and the interval phase.
    ///   - completedAt: when the task was last completed, for completion-anchored rules.
    public func nextOccurrence(
        of rule: RecurrenceRule,
        start: Date,
        after date: Date,
        completedAt: Date? = nil,
        occurrencesSoFar: Int = 0
    ) -> Date? {
        guard rule.isValid else { return nil }
        if let limit = rule.occurrenceLimit, occurrencesSoFar >= limit { return nil }

        // A completion-anchored rule simply counts forward from the last time
        // the user actually did the thing.
        if rule.anchor == .completion {
            let from = completedAt ?? date
            guard let next = advance(from: calendar.startOfDay(for: from), by: rule) else { return nil }
            return withinBounds(next, rule: rule) ? next : nil
        }

        let anchorDay = calendar.startOfDay(for: start)
        var cursor = calendar.startOfDay(for: date)

        for _ in 0..<Self.searchLimitDays {
            guard let next = calendar.date(byAdding: .day, value: 1, to: cursor) else { return nil }
            cursor = next
            if matches(cursor, rule: rule, anchor: anchorDay) {
                return withinBounds(cursor, rule: rule) ? cursor : nil
            }
            if let end = rule.endDate, cursor > calendar.startOfDay(for: end) { return nil }
        }
        return nil
    }

    /// All occurrences inside a range, capped so a UI can never ask for a
    /// runaway list.
    public func occurrences(
        of rule: RecurrenceRule,
        start: Date,
        in range: Range<Date>,
        limit: Int = 200
    ) -> [Date] {
        guard rule.isValid, limit > 0 else { return [] }
        var results: [Date] = []
        var cursor = range.lowerBound.addingTimeInterval(-1)

        while results.count < limit {
            guard let next = nextOccurrence(
                of: rule,
                start: start,
                after: cursor,
                occurrencesSoFar: results.count
            ) else { break }
            guard next < range.upperBound else { break }
            if next >= range.lowerBound { results.append(next) }
            cursor = next
        }
        return results
    }

    private func advance(from date: Date, by rule: RecurrenceRule) -> Date? {
        switch rule.frequency {
        case .daily: return calendar.date(byAdding: .day, value: rule.interval, to: date)
        case .weekly: return calendar.date(byAdding: .weekOfYear, value: rule.interval, to: date)
        case .monthly: return calendar.date(byAdding: .month, value: rule.interval, to: date)
        case .yearly: return calendar.date(byAdding: .year, value: rule.interval, to: date)
        }
    }

    private func withinBounds(_ date: Date, rule: RecurrenceRule) -> Bool {
        guard let end = rule.endDate else { return true }
        return date <= calendar.startOfDay(for: end)
    }

    private func matches(_ date: Date, rule: RecurrenceRule, anchor: Date) -> Bool {
        switch rule.frequency {
        case .daily:
            guard let days = calendar.dateComponents([.day], from: anchor, to: date).day else { return false }
            return days >= 0 && days % rule.interval == 0

        case .weekly:
            let weekday = calendar.component(.weekday, from: date)
            let wanted = rule.weekdays.isEmpty ? [calendar.component(.weekday, from: anchor)] : Array(rule.weekdays)
            guard wanted.contains(weekday) else { return false }
            guard rule.interval > 1 else { return date >= anchor }
            // Compare week starts so the interval phase is stable regardless of
            // which weekday within the week is being tested.
            guard
                let anchorWeek = calendar.dateInterval(of: .weekOfYear, for: anchor)?.start,
                let dateWeek = calendar.dateInterval(of: .weekOfYear, for: date)?.start,
                let weeks = calendar.dateComponents([.weekOfYear], from: anchorWeek, to: dateWeek).weekOfYear
            else { return false }
            return weeks >= 0 && weeks % rule.interval == 0

        case .monthly:
            let wantedDay = rule.dayOfMonth ?? calendar.component(.day, from: anchor)
            guard let range = calendar.range(of: .day, in: .month, for: date) else { return false }
            // "The 31st" means the last day in a month that has no 31st.
            let effectiveDay = min(wantedDay, range.upperBound - 1)
            guard calendar.component(.day, from: date) == effectiveDay else { return false }
            guard let months = calendar.dateComponents([.month], from: anchor, to: date).month else { return false }
            return months >= 0 && months % rule.interval == 0

        case .yearly:
            let anchorComponents = calendar.dateComponents([.month, .day], from: anchor)
            let dateComponents = calendar.dateComponents([.month, .day], from: date)
            guard anchorComponents.month == dateComponents.month else { return false }
            // 29 February falls back to the 28th in common years.
            let wantedDay = anchorComponents.day ?? 1
            guard let range = calendar.range(of: .day, in: .month, for: date) else { return false }
            let effectiveDay = min(wantedDay, range.upperBound - 1)
            guard dateComponents.day == effectiveDay else { return false }
            guard let years = calendar.dateComponents([.year], from: anchor, to: date).year else { return false }
            return years >= 0 && years % rule.interval == 0
        }
    }
}
