import Foundation
import EventKit
import SpokenKit

/// Read and write access to the user's calendars, via EventKit.
///
/// EventKit is used rather than any provider API on purpose: a Google account
/// already configured in iOS Settings shows up here for free, with no OAuth, no
/// tokens to store and nothing to keep in sync. A direct provider integration
/// can be added later as an optional module behind this same surface.
///
/// Permission is never assumed. Every entry point reports what it could not do
/// so the UI can explain rather than silently show an empty week.
@MainActor
@Observable
final class CalendarService {
    enum Access: Equatable {
        case notDetermined
        case denied
        case restricted
        /// iOS 17 can grant write-only access, which is enough to add a block
        /// but not to show the user's day.
        case writeOnly
        case full

        var canRead: Bool { self == .full }
        var canWrite: Bool { self == .full || self == .writeOnly }
    }

    private let store = EKEventStore()
    private(set) var access: Access = .notDetermined
    /// Calendars the user has chosen to see. Empty means all of them.
    var visibleCalendarIdentifiers: Set<String> = []

    init() {
        access = Self.currentAccess()
    }

    private static func currentAccess() -> Access {
        switch EKEventStore.authorizationStatus(for: .event) {
        case .notDetermined: return .notDetermined
        case .restricted: return .restricted
        case .denied: return .denied
        case .fullAccess: return .full
        case .writeOnly: return .writeOnly
        @unknown default: return .notDetermined
        }
    }

    /// Asks for read access. Safe to call more than once.
    @discardableResult
    func requestAccess() async -> Access {
        do {
            _ = try await store.requestFullAccessToEvents()
        } catch {
            // A thrown error here means the request could not be presented.
            // The status below is still the truth, so fall through to it.
        }
        access = Self.currentAccess()
        return access
    }

    // MARK: - Reading

    func calendars() -> [EKCalendar] {
        guard access.canRead else { return [] }
        return store.calendars(for: .event).sorted { $0.title < $1.title }
    }

    /// Events in a range, filtered to the calendars the user chose to see.
    func events(in range: Range<Date>) -> [EKEvent] {
        guard access.canRead else { return [] }
        let selected = store.calendars(for: .event).filter {
            visibleCalendarIdentifiers.isEmpty || visibleCalendarIdentifiers.contains($0.calendarIdentifier)
        }
        guard !selected.isEmpty else { return [] }

        let predicate = store.predicateForEvents(
            withStart: range.lowerBound,
            end: range.upperBound,
            calendars: selected
        )
        return store.events(matching: predicate).sorted { $0.startDate < $1.startDate }
    }

    /// Calendar commitments as the capacity planner sees them. All-day events
    /// are skipped: a birthday does not consume the working day.
    func busyBlocks(in range: Range<Date>) -> [BusyBlock] {
        events(in: range)
            .filter { !$0.isAllDay && $0.status != .canceled && $0.availability != .free }
            .compactMap { event in
                guard let start = event.startDate, let end = event.endDate, end > start else { return nil }
                return BusyBlock(start: start, end: end)
            }
    }

    // MARK: - Writing

    enum CalendarError: LocalizedError {
        case noWriteAccess
        case noWritableCalendar
        case eventNotFound
        case underlying(String)

        var errorDescription: String? {
            switch self {
            case .noWriteAccess:
                return "Spoken doesn't have permission to change your calendar."
            case .noWritableCalendar:
                return "There's no calendar available to write to."
            case .eventNotFound:
                return "That event is no longer in your calendar."
            case .underlying(let message):
                return message
            }
        }

        var recoverySuggestion: String? {
            switch self {
            case .noWriteAccess:
                return "You can turn this on in Settings › Privacy › Calendars."
            case .noWritableCalendar:
                return "Add a calendar in the Calendar app, then try again."
            default:
                return nil
            }
        }
    }

    /// Mirrors a time block into the user's calendar and returns the event
    /// identifier to store alongside it.
    @discardableResult
    func createEvent(
        title: String,
        start: Date,
        end: Date,
        notes: String? = nil,
        calendarIdentifier: String? = nil
    ) throws -> String {
        guard access.canWrite else { throw CalendarError.noWriteAccess }

        let calendar = calendarIdentifier.flatMap { store.calendar(withIdentifier: $0) }
            ?? store.defaultCalendarForNewEvents
        guard let calendar, calendar.allowsContentModifications else {
            throw CalendarError.noWritableCalendar
        }

        let event = EKEvent(eventStore: store)
        event.title = title
        event.startDate = start
        event.endDate = end
        event.notes = notes
        event.calendar = calendar

        do {
            try store.save(event, span: .thisEvent, commit: true)
        } catch {
            throw CalendarError.underlying(error.localizedDescription)
        }
        return event.eventIdentifier
    }

    func updateEvent(identifier: String, title: String, start: Date, end: Date) throws {
        guard access.canWrite else { throw CalendarError.noWriteAccess }
        guard let event = store.event(withIdentifier: identifier) else {
            throw CalendarError.eventNotFound
        }
        event.title = title
        event.startDate = start
        event.endDate = end
        do {
            try store.save(event, span: .thisEvent, commit: true)
        } catch {
            throw CalendarError.underlying(error.localizedDescription)
        }
    }

    /// Removes a mirrored event. A missing event is not an error — the user may
    /// have deleted it in the Calendar app, which is fine.
    func deleteEvent(identifier: String) throws {
        guard access.canWrite else { throw CalendarError.noWriteAccess }
        guard let event = store.event(withIdentifier: identifier) else { return }
        do {
            try store.remove(event, span: .thisEvent, commit: true)
        } catch {
            throw CalendarError.underlying(error.localizedDescription)
        }
    }

    // MARK: - Conflicts

    /// Existing commitments that overlap a proposed block, so the user is told
    /// before double-booking rather than after.
    func conflicts(start: Date, end: Date) -> [EKEvent] {
        guard access.canRead, end > start else { return [] }
        return events(in: start..<end).filter { event in
            guard !event.isAllDay, event.availability != .free else { return false }
            guard let eventStart = event.startDate, let eventEnd = event.endDate else { return false }
            return eventStart < end && start < eventEnd
        }
    }
}
