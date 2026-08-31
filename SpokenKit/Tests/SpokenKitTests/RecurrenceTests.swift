import Foundation
import Testing
@testable import SpokenKit

@Suite("Recurrence")
struct RecurrenceTests {
    var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
        return calendar
    }

    var calculator: RecurrenceCalculator { RecurrenceCalculator(calendar: calendar) }

    private func date(_ string: String) -> Date {
        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.timeZone = calendar.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: string)!
    }

    @Test("Daily rules step by their interval")
    func daily() {
        let rule = RecurrenceRule(frequency: .daily, interval: 3)
        let start = date("2026-01-01")
        let next = calculator.nextOccurrence(of: rule, start: start, after: start)
        #expect(next == date("2026-01-04"))
    }

    @Test("Weekly rules fire on the chosen weekdays")
    func weeklyOnWeekdays() {
        // Monday and Thursday. 2026-01-01 is a Thursday.
        let rule = RecurrenceRule(frequency: .weekly, weekdays: [2, 5])
        let start = date("2026-01-01")
        let occurrences = calculator.occurrences(
            of: rule,
            start: start,
            in: date("2026-01-01")..<date("2026-01-15")
        )
        #expect(occurrences == [
            date("2026-01-01"), date("2026-01-05"),
            date("2026-01-08"), date("2026-01-12")
        ])
    }

    @Test("Weekly rules default to the start date's weekday")
    func weeklyDefault() {
        let rule = RecurrenceRule(frequency: .weekly)
        let start = date("2026-01-01")
        #expect(calculator.nextOccurrence(of: rule, start: start, after: start) == date("2026-01-08"))
    }

    @Test("Every other week keeps its phase")
    func biweekly() {
        let rule = RecurrenceRule(frequency: .weekly, interval: 2)
        let start = date("2026-01-01")
        let first = calculator.nextOccurrence(of: rule, start: start, after: start)
        #expect(first == date("2026-01-15"))
        let second = calculator.nextOccurrence(of: rule, start: start, after: first!)
        #expect(second == date("2026-01-29"))
    }

    /// The classic month-length bug.
    @Test("The 31st falls back to the last day of shorter months")
    func monthEndClamping() {
        let rule = RecurrenceRule(frequency: .monthly, dayOfMonth: 31)
        let start = date("2026-01-31")
        let occurrences = calculator.occurrences(
            of: rule,
            start: start,
            in: date("2026-02-01")..<date("2026-05-01")
        )
        #expect(occurrences == [date("2026-02-28"), date("2026-03-31"), date("2026-04-30")])
    }

    @Test("Yearly rules survive leap years")
    func leapYear() {
        let rule = RecurrenceRule(frequency: .yearly)
        let start = date("2024-02-29")
        let next = calculator.nextOccurrence(of: rule, start: start, after: date("2024-03-01"))
        #expect(next == date("2025-02-28"))
    }

    /// The difference between "the 1st of the month" and "three days after I
    /// last did it".
    @Test("Completion-anchored rules count from the completion")
    func completionAnchored() {
        let rule = RecurrenceRule(frequency: .daily, interval: 3, anchor: .completion)
        let start = date("2026-01-01")
        let next = calculator.nextOccurrence(
            of: rule,
            start: start,
            after: date("2026-01-20"),
            completedAt: date("2026-01-18")
        )
        #expect(next == date("2026-01-21"))
    }

    @Test("An end date stops the series")
    func endDate() {
        let rule = RecurrenceRule(frequency: .daily, endDate: date("2026-01-03"))
        let start = date("2026-01-01")
        #expect(calculator.nextOccurrence(of: rule, start: start, after: date("2026-01-02")) == date("2026-01-03"))
        #expect(calculator.nextOccurrence(of: rule, start: start, after: date("2026-01-03")) == nil)
    }

    @Test("An occurrence limit stops the series")
    func occurrenceLimit() {
        let rule = RecurrenceRule(frequency: .daily, occurrenceLimit: 3)
        let start = date("2026-01-01")
        let occurrences = calculator.occurrences(
            of: rule,
            start: start,
            in: date("2026-01-01")..<date("2026-02-01")
        )
        #expect(occurrences.count == 3)
    }

    @Test("An invalid rule produces nothing rather than crashing")
    func invalidRule() {
        let rule = RecurrenceRule(frequency: .daily, interval: 0)
        #expect(rule.interval == 1)

        var broken = RecurrenceRule(frequency: .daily)
        broken.interval = 0
        #expect(!broken.isValid)
        #expect(calculator.nextOccurrence(of: broken, start: Date(), after: Date()) == nil)
    }

    @Test("A range request is capped")
    func rangeIsCapped() {
        let rule = RecurrenceRule(frequency: .daily)
        let start = date("2026-01-01")
        let occurrences = calculator.occurrences(
            of: rule,
            start: start,
            in: date("2026-01-01")..<date("2027-01-01"),
            limit: 10
        )
        #expect(occurrences.count == 10)
    }

    @Test("Rules describe themselves in plain language")
    func summaries() {
        #expect(RecurrenceRule(frequency: .daily).summary == "Every day")
        #expect(RecurrenceRule(frequency: .daily, interval: 3).summary == "Every 3 days")
        #expect(RecurrenceRule(frequency: .monthly).summary == "Every month")
    }
}

@Suite("Capacity")
struct CapacityTests {
    let planner = CapacityPlanner()
    let now = Date(timeIntervalSince1970: 1_770_000_000)

    private func hours(_ n: Double) -> Date { now.addingTimeInterval(n * 3600) }

    @Test("Overcommitment is reported in the product's own words")
    func overcommitmentIsNamed() {
        let report = planner.report(
            plannedDurations: Array(repeating: 3 * 3600, count: 7),
            busy: [BusyBlock(start: hours(2), end: hours(4))],
            windows: [WorkingWindow(start: hours(0), end: hours(15))]
        )
        #expect(report.isOvercommitted)
        #expect(report.load > 1)
        #expect(report.summary == "You've planned 21h of work but only have 13h free.")
    }

    @Test("A double-booked hour is only subtracted once")
    func overlappingEventsMergeCleanly() {
        let report = planner.report(
            plannedDurations: [],
            busy: [
                BusyBlock(start: hours(1), end: hours(3)),
                BusyBlock(start: hours(2), end: hours(4))
            ],
            windows: [WorkingWindow(start: hours(0), end: hours(8))]
        )
        #expect(report.committedDuration == 3 * 3600)
        #expect(report.availableDuration == 5 * 3600)
    }

    @Test("Events outside the working window do not consume it")
    func eventsOutsideWindowIgnored() {
        let report = planner.report(
            plannedDurations: [],
            busy: [BusyBlock(start: hours(-5), end: hours(-3))],
            windows: [WorkingWindow(start: hours(0), end: hours(8))]
        )
        #expect(report.availableDuration == 8 * 3600)
    }

    @Test("Events straddling the window edge are clipped")
    func straddlingEventsClipped() {
        let report = planner.report(
            plannedDurations: [],
            busy: [BusyBlock(start: hours(-1), end: hours(2))],
            windows: [WorkingWindow(start: hours(0), end: hours(8))]
        )
        #expect(report.committedDuration == 2 * 3600)
    }

    @Test("Rest is a commitment like any other")
    func intentionalTimeConsumesCapacity() {
        let report = planner.report(
            plannedDurations: [3600],
            busy: [BusyBlock(start: hours(0), end: hours(6), isIntentionalTime: true)],
            windows: [WorkingWindow(start: hours(0), end: hours(8))]
        )
        #expect(report.availableDuration == 2 * 3600)
    }

    @Test("A full calendar is described honestly")
    func fullCalendar() {
        let report = planner.report(
            plannedDurations: [3600],
            busy: [BusyBlock(start: hours(0), end: hours(8))],
            windows: [WorkingWindow(start: hours(0), end: hours(8))]
        )
        #expect(report.availableDuration == 0)
        #expect(report.summary == "Your calendar is already full.")
    }

    @Test("Nothing planned says so")
    func nothingPlanned() {
        let report = planner.report(
            plannedDurations: [],
            busy: [],
            windows: [WorkingWindow(start: hours(0), end: hours(8))]
        )
        #expect(report.summary == "Nothing planned yet.")
        #expect(!report.isOvercommitted)
    }
}
