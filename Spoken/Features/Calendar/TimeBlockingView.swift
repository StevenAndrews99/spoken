import SwiftUI
import SwiftData
import EventKit
import SpokenKit

/// A day, as a column of hours, with calendar events and blocked-out time
/// side by side.
///
/// Tasks and blocks stay separate objects with a link between them. A task is
/// an action; a block is an allocation of time to it. Conflating them is how
/// calendars end up full of half-finished to-dos.
struct TimeBlockingView: View {
    @Environment(\.modelContext) private var context
    @Environment(CalendarService.self) private var calendarService

    @State private var date = Date()
    @State private var events: [EKEvent] = []
    @State private var schedulingTask: TaskItem?
    @State private var isRequestingAccess = false

    @Query private var blocks: [TimeBlock]
    @Query private var allTasks: [TaskItem]

    private let hourHeight: CGFloat = 56
    private let startHour = 6
    private let endHour = 23

    private var dayRange: Range<Date> { DayMath().today(date) }

    private var dayBlocks: [TimeBlock] {
        blocks.filter { dayRange.contains($0.startDate) }
    }

    private var unscheduled: [TaskItem] {
        allTasks
            .filter { $0.status.isOpen && !$0.isSomeday && $0.scheduledStart == nil }
            .sorted { $0.signalScore > $1.signalScore }
    }

    var body: some View {
        VStack(spacing: 0) {
            dateBar

            if calendarService.access == .notDetermined {
                calendarPrompt
            } else if calendarService.access == .denied || calendarService.access == .restricted {
                calendarDenied
            }

            ScrollView {
                VStack(spacing: Theme.Spacing.xl) {
                    dayGrid
                    unscheduledSection
                }
                .padding(.bottom, Theme.Spacing.xxxl)
            }
        }
        .background(Theme.Colors.background)
        .navigationTitle("Time blocking")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $schedulingTask) { task in
            ScheduleTaskView(task: task, day: date)
        }
        .task(id: date) { reloadEvents() }
    }

    private var dateBar: some View {
        HStack {
            Button {
                shift(by: -1)
            } label: {
                Image(systemName: "chevron.left").frame(width: 44, height: 44)
            }
            .accessibilityLabel("Previous day")

            Spacer()
            VStack(spacing: 0) {
                Text(Format.longDate(date))
                    .font(Theme.Typography.cardTitle)
                    .foregroundStyle(Theme.Colors.textPrimary)
                if !DayMath().isSameDay(date, Date()) {
                    Button("Today") { withAnimation(Theme.Motion.quick) { date = Date() } }
                        .font(Theme.Typography.caption)
                }
            }
            Spacer()

            Button {
                shift(by: 1)
            } label: {
                Image(systemName: "chevron.right").frame(width: 44, height: 44)
            }
            .accessibilityLabel("Next day")
        }
        .padding(.horizontal, Theme.Spacing.m)
        .background(Theme.Colors.background)
    }

    private var calendarPrompt: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            Text("Show your calendar here?")
                .font(Theme.Typography.cardTitle)
            Text("Spoken reads your existing calendars so it can tell how much of the day is genuinely free. Nothing is uploaded, and nothing is changed unless you ask.")
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
            Button("Connect calendar") {
                isRequestingAccess = true
                _Concurrency.Task {
                    await calendarService.requestAccess()
                    reloadEvents()
                    isRequestingAccess = false
                }
            }
            .buttonStyle(SoftButtonStyle(isProminent: true))
            .disabled(isRequestingAccess)
        }
        .padding(Theme.Spacing.l)
        .background(PaletteToken.blue.soft)
    }

    private var calendarDenied: some View {
        HStack(spacing: Theme.Spacing.s) {
            Image(systemName: "calendar.badge.exclamationmark")
            Text("Calendar access is off, so free time is estimated from your working hours only. You can turn it on in Settings › Privacy › Calendars.")
                .font(Theme.Typography.caption)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .foregroundStyle(Theme.Colors.textSecondary)
        .padding(Theme.Spacing.m)
        .background(PaletteToken.sand.soft)
        .accessibilityElement(children: .combine)
    }

    private var dayGrid: some View {
        ZStack(alignment: .topLeading) {
            VStack(spacing: 0) {
                ForEach(startHour..<endHour, id: \.self) { hour in
                    HStack(alignment: .top, spacing: Theme.Spacing.s) {
                        Text(hourLabel(hour))
                            .font(Theme.Typography.caption)
                            .monospacedDigit()
                            .foregroundStyle(Theme.Colors.textTertiary)
                            .frame(width: 46, alignment: .trailing)
                        Rectangle()
                            .fill(Theme.Colors.separator)
                            .frame(height: 1)
                    }
                    .frame(height: hourHeight, alignment: .top)
                }
            }

            ForEach(dayBlocks) { block in
                blockView(
                    title: block.title,
                    subtitle: block.task?.project?.name ?? block.kind.title,
                    start: block.startDate,
                    end: block.endDate,
                    token: block.isIntentionalTime ? .mint : .blue,
                    isEvent: false
                )
            }

            ForEach(events, id: \.eventIdentifier) { event in
                if let start = event.startDate, let end = event.endDate, !event.isAllDay {
                    blockView(
                        title: event.title ?? "Busy",
                        subtitle: event.calendar?.title ?? "",
                        start: start,
                        end: end,
                        token: .slate,
                        isEvent: true
                    )
                }
            }
        }
        .padding(.horizontal, Theme.Spacing.m)
        .padding(.top, Theme.Spacing.m)
    }

    private func blockView(
        title: String,
        subtitle: String,
        start: Date,
        end: Date,
        token: PaletteToken,
        isEvent: Bool
    ) -> some View {
        let offset = offsetFor(start)
        let height = max(22, CGFloat(end.timeIntervalSince(start) / 3600) * hourHeight)

        return VStack(alignment: .leading, spacing: 1) {
            Text(title)
                .font(Theme.Typography.caption.weight(.semibold))
                .foregroundStyle(Theme.Colors.textPrimary)
                .lineLimit(1)
            if !subtitle.isEmpty {
                Text(subtitle)
                    .font(.system(size: 10, design: .rounded))
                    .foregroundStyle(Theme.Colors.textSecondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(Theme.Spacing.xs)
        .frame(maxWidth: .infinity, alignment: .leading)
        .frame(height: height, alignment: .top)
        .background(
            RoundedRectangle(cornerRadius: Theme.Radius.small, style: .continuous)
                .fill(token.soft)
                .overlay(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 2)
                        .fill(token.color.opacity(isEvent ? 0.5 : 1))
                        .frame(width: 3)
                }
        )
        .padding(.leading, 54)
        .offset(y: offset)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(title), \(Format.timeRange(start, end))")
    }

    private var unscheduledSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Not yet scheduled", subtitle: "Tap to give it a slot")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: 0) {
                    ForEach(unscheduled.prefix(8)) { task in
                        Button { schedulingTask = task } label: {
                            HStack {
                                TaskRow(task: task, showsSignal: true)
                                Image(systemName: "calendar.badge.plus")
                                    .foregroundStyle(Theme.Colors.accent)
                            }
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .padding(.horizontal, Theme.Spacing.l)
    }

    // MARK: - Helpers

    private func hourLabel(_ hour: Int) -> String {
        let components = DateComponents(hour: hour)
        guard let date = Calendar.current.date(from: components) else { return "\(hour)" }
        return date.formatted(.dateTime.hour())
    }

    private func offsetFor(_ date: Date) -> CGFloat {
        let calendar = Calendar.current
        let hour = calendar.component(.hour, from: date)
        let minute = calendar.component(.minute, from: date)
        let hours = CGFloat(hour - startHour) + CGFloat(minute) / 60
        return max(0, hours * hourHeight)
    }

    private func shift(by days: Int) {
        withAnimation(Theme.Motion.quick) {
            date = Calendar.current.date(byAdding: .day, value: days, to: date) ?? date
        }
    }

    private func reloadEvents() {
        events = calendarService.events(in: dayRange)
    }
}

/// Puts a task in a slot, warning about clashes before they happen.
struct ScheduleTaskView: View {
    let task: TaskItem
    let day: Date

    @Environment(\.modelContext) private var context
    @Environment(CalendarService.self) private var calendarService
    @Environment(\.dismiss) private var dismiss

    @State private var start = Date()
    @State private var minutes: Double = 60
    @State private var kind: TimeBlockKind = .focus
    @State private var mirrorToCalendar = false
    @State private var conflicts: [EKEvent] = []
    @State private var errorMessage: String?

    private var end: Date { start.addingTimeInterval(minutes * 60) }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(task.title)
                        .font(Theme.Typography.cardTitle)
                    if let project = task.project {
                        Chip(title: project.name, symbolName: project.symbolName, token: project.colorToken)
                    }
                }

                Section("When") {
                    DatePicker("Starts", selection: $start)
                    DurationStepper(minutes: $minutes, title: "For")
                    Picker("Kind", selection: $kind) {
                        ForEach(TimeBlockKind.allCases, id: \.self) {
                            Label($0.title, systemImage: $0.symbolName).tag($0)
                        }
                    }
                }

                if !conflicts.isEmpty {
                    Section {
                        ForEach(conflicts, id: \.eventIdentifier) { event in
                            Label(event.title ?? "Busy", systemImage: "exclamationmark.triangle")
                                .foregroundStyle(PaletteToken.peach.color)
                        }
                    } header: {
                        Text("Already booked")
                    } footer: {
                        Text("You can still schedule it — just so you know.")
                    }
                }

                if calendarService.access.canWrite {
                    Section {
                        Toggle("Also add to my calendar", isOn: $mirrorToCalendar)
                    } footer: {
                        Text("Creates a real calendar event you'll see in other apps.")
                    }
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage)
                            .font(Theme.Typography.caption)
                            .foregroundStyle(PaletteToken.peach.color)
                    }
                }
            }
            .navigationTitle("Schedule")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add", action: schedule).fontWeight(.semibold)
                }
            }
            .onAppear {
                minutes = (task.estimatedDuration ?? 3600) / 60
                start = defaultStart()
                checkConflicts()
            }
            .onChange(of: start) { _, _ in checkConflicts() }
            .onChange(of: minutes) { _, _ in checkConflicts() }
        }
    }

    /// The next round hour on the chosen day, or now if that has passed.
    private func defaultStart() -> Date {
        let calendar = Calendar.current
        let base = calendar.startOfDay(for: day)
        let hour = calendar.isDate(day, inSameDayAs: Date())
            ? calendar.component(.hour, from: Date()) + 1
            : 9
        return calendar.date(byAdding: .hour, value: min(hour, 22), to: base) ?? base
    }

    private func checkConflicts() {
        conflicts = calendarService.conflicts(start: start, end: end)
    }

    private func schedule() {
        let block = TimeBlock(title: task.title, startDate: start, endDate: end, kind: kind)
        block.task = task
        block.project = task.project
        block.goal = task.goal
        context.insert(block)

        TaskService(context: context).schedule(task, start: start, duration: minutes * 60)

        if mirrorToCalendar {
            do {
                block.calendarEventIdentifier = try calendarService.createEvent(
                    title: task.title,
                    start: start,
                    end: end,
                    notes: task.project.map { "Spoken · \($0.name)" }
                )
            } catch {
                // The block is still saved; only the mirror failed. Say so
                // rather than pretending it worked.
                errorMessage = (error as? CalendarService.CalendarError)?.errorDescription
                    ?? error.localizedDescription
                return
            }
        }

        try? context.save()
        Haptics.light()
        dismiss()
    }
}
