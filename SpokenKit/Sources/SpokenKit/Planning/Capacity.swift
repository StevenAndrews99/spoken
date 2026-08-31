import Foundation

/// A block of time that is already spoken for — a calendar event, or a focus
/// block the user has already committed to.
public struct BusyBlock: Sendable, Equatable {
    public var start: Date
    public var end: Date
    /// Rest, family time and recovery are commitments too. They reduce the
    /// hours available for tasks, and that is correct, not a problem to solve.
    public var isIntentionalTime: Bool

    public init(start: Date, end: Date, isIntentionalTime: Bool = false) {
        self.start = start
        self.end = end
        self.isIntentionalTime = isIntentionalTime
    }

    public var duration: TimeInterval { max(0, end.timeIntervalSince(start)) }
}

/// The hours a user is willing to give to planned work on a given day.
public struct WorkingWindow: Sendable, Equatable {
    public var start: Date
    public var end: Date

    public init(start: Date, end: Date) {
        self.start = start
        self.end = end
    }

    public var duration: TimeInterval { max(0, end.timeIntervalSince(start)) }
}

/// What the user has planned versus what the day or week can actually hold.
public struct CapacityReport: Sendable, Equatable {
    public var plannedDuration: TimeInterval
    public var committedDuration: TimeInterval
    public var availableDuration: TimeInterval
    public var windowDuration: TimeInterval

    public init(
        plannedDuration: TimeInterval,
        committedDuration: TimeInterval,
        availableDuration: TimeInterval,
        windowDuration: TimeInterval
    ) {
        self.plannedDuration = plannedDuration
        self.committedDuration = committedDuration
        self.availableDuration = availableDuration
        self.windowDuration = windowDuration
    }

    public var overcommitment: TimeInterval { plannedDuration - availableDuration }
    public var isOvercommitted: Bool { overcommitment > 0 }

    /// 0...∞. Above 1 means more planned than the time allows.
    public var load: Double {
        guard availableDuration > 0 else { return plannedDuration > 0 ? .infinity : 0 }
        return (plannedDuration / availableDuration).rounded(places: 3)
    }

    /// The observation the brief asks for, in the product's voice.
    public var summary: String {
        guard plannedDuration > 0 else { return "Nothing planned yet." }
        if availableDuration <= 0 {
            return "Your calendar is already full."
        }
        if isOvercommitted {
            return "You've planned \(Self.hours(plannedDuration)) of work but only have \(Self.hours(availableDuration)) free."
        }
        return "\(Self.hours(plannedDuration)) planned, \(Self.hours(availableDuration)) free."
    }

    static func hours(_ interval: TimeInterval) -> String {
        let totalMinutes = Int((interval / 60).rounded())
        let hours = totalMinutes / 60
        let minutes = totalMinutes % 60
        if hours == 0 { return "\(minutes)m" }
        if minutes == 0 { return "\(hours)h" }
        return "\(hours)h \(minutes)m"
    }
}

/// Works out how much room is genuinely left in a day or a week.
///
/// This is what lets the app say "you've planned 21 hours but only have 13
/// free" *before* the user commits to an impossible week, rather than pointing
/// it out in the review afterwards.
public struct CapacityPlanner: Sendable {
    public init() {}

    public func report(
        plannedDurations: [TimeInterval],
        busy: [BusyBlock],
        windows: [WorkingWindow]
    ) -> CapacityReport {
        let planned = plannedDurations.reduce(0) { $0 + max(0, $1) }
        let windowDuration = windows.reduce(0) { $0 + $1.duration }
        let committed = windows.reduce(0) { total, window in
            total + overlap(of: busy, with: window)
        }
        return CapacityReport(
            plannedDuration: planned,
            committedDuration: committed,
            availableDuration: max(0, windowDuration - committed),
            windowDuration: windowDuration
        )
    }

    /// Total busy time inside a window, merging overlapping blocks so a
    /// double-booked hour is only subtracted once.
    private func overlap(of busy: [BusyBlock], with window: WorkingWindow) -> TimeInterval {
        let clipped = busy
            .map { (start: max($0.start, window.start), end: min($0.end, window.end)) }
            .filter { $0.end > $0.start }
            .sorted { $0.start < $1.start }

        var total: TimeInterval = 0
        var currentStart: Date?
        var currentEnd: Date?

        for block in clipped {
            guard let start = currentStart, let end = currentEnd else {
                currentStart = block.start
                currentEnd = block.end
                continue
            }
            if block.start <= end {
                currentEnd = max(end, block.end)
            } else {
                total += end.timeIntervalSince(start)
                currentStart = block.start
                currentEnd = block.end
            }
        }
        if let start = currentStart, let end = currentEnd {
            total += end.timeIntervalSince(start)
        }
        return total
    }
}
