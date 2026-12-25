import Foundation

/// What happened on a single day, from the streak's point of view.
public struct DayRecord: Sendable, Equatable {
    public var date: Date
    /// At least one piece of meaningful work was completed.
    public var hadMeaningfulProgress: Bool
    /// The user marked this as rest, family time, vacation or recovery.
    public var wasIntentionalTime: Bool

    public init(date: Date, hadMeaningfulProgress: Bool, wasIntentionalTime: Bool = false) {
        self.date = date
        self.hadMeaningfulProgress = hadMeaningfulProgress
        self.wasIntentionalTime = wasIntentionalTime
    }
}

public struct Streak: Sendable, Equatable, Codable {
    /// Days of meaningful progress in the current run.
    public var current: Int
    public var best: Int
    /// Rest days inside the current run. Shown so the streak reads as honest.
    public var protectedDays: Int

    public init(current: Int, best: Int, protectedDays: Int = 0) {
        self.current = current
        self.best = best
        self.protectedDays = protectedDays
    }

    public static let none = Streak(current: 0, best: 0)
}

/// Counts consecutive days of meaningful progress.
///
/// The rule that matters here: a deliberate rest day *protects* a streak rather
/// than breaking it. It does not extend the count either — the number stays
/// honest — but taking a Sunday off must never cost the user their run.
public struct StreakCalculator: Sendable {
    public init() {}

    public func streak(from records: [DayRecord], asOf now: Date, calendar: Calendar = .current) -> Streak {
        guard !records.isEmpty else { return .none }

        var byDay: [Date: DayRecord] = [:]
        for record in records {
            let day = calendar.startOfDay(for: record.date)
            if let existing = byDay[day] {
                byDay[day] = DayRecord(
                    date: day,
                    hadMeaningfulProgress: existing.hadMeaningfulProgress || record.hadMeaningfulProgress,
                    wasIntentionalTime: existing.wasIntentionalTime || record.wasIntentionalTime
                )
            } else {
                byDay[day] = DayRecord(
                    date: day,
                    hadMeaningfulProgress: record.hadMeaningfulProgress,
                    wasIntentionalTime: record.wasIntentionalTime
                )
            }
        }

        let today = calendar.startOfDay(for: now)
        var cursor = today
        var current = 0
        var protectedDays = 0

        // A day that has not finished yet cannot break anything, so an empty
        // today is simply skipped rather than counted as a miss.
        if byDay[today]?.hadMeaningfulProgress != true, byDay[today]?.wasIntentionalTime != true {
            cursor = calendar.date(byAdding: .day, value: -1, to: cursor) ?? cursor
        }

        while let record = byDay[cursor] {
            if record.hadMeaningfulProgress {
                current += 1
            } else if record.wasIntentionalTime {
                protectedDays += 1
            } else {
                break
            }
            guard let previous = calendar.date(byAdding: .day, value: -1, to: cursor) else { break }
            cursor = previous
        }

        return Streak(current: current, best: max(current, longestRun(in: byDay, calendar: calendar)), protectedDays: protectedDays)
    }

    /// Longest historical run, applying the same rest-protects-the-run rule.
    private func longestRun(in byDay: [Date: DayRecord], calendar: Calendar) -> Int {
        let days = byDay.keys.sorted()
        var best = 0
        var run = 0
        var previousDay: Date?

        for day in days {
            guard let record = byDay[day] else { continue }
            let isConsecutive = previousDay.map {
                calendar.dateComponents([.day], from: $0, to: day).day == 1
            } ?? false

            if !isConsecutive { run = 0 }

            if record.hadMeaningfulProgress {
                run += 1
                best = max(best, run)
            } else if !record.wasIntentionalTime {
                run = 0
            }
            previousDay = day
        }
        return best
    }
}
