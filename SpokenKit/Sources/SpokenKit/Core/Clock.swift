import Foundation

/// Injectable source of "now".
///
/// Every engine takes time as an input rather than reading `Date()` internally,
/// which is what makes deadline, staleness, streak and momentum logic testable.
public protocol Clock: Sendable {
    var now: Date { get }
    var calendar: Calendar { get }
}

public struct SystemClock: Clock {
    public var calendar: Calendar

    public init(calendar: Calendar = .current) {
        self.calendar = calendar
    }

    public var now: Date { Date() }
}

/// A clock frozen at a fixed instant, for tests and previews.
public struct FixedClock: Clock {
    public let now: Date
    public var calendar: Calendar

    public init(now: Date, calendar: Calendar = Calendar(identifier: .gregorian)) {
        self.now = now
        var cal = calendar
        cal.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
        self.calendar = cal
    }
}
