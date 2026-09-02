import SwiftUI
import SwiftData
import SpokenKit

/// A single stretch of deliberate work.
///
/// The screen shows why the task matters as well as what it is. The whole point
/// of the product is connecting effort to something that counts, and a focus
/// timer that forgets to say so is just a stopwatch.
struct FocusSessionView: View {
    let task: TaskItem

    @Environment(\.modelContext) private var context
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var session: FocusSession?
    @State private var elapsed: TimeInterval = 0
    @State private var plannedMinutes: Double = 25
    @State private var isRunning = false

    private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        ZStack {
            Theme.Colors.background.ignoresSafeArea()

            VStack(spacing: Theme.Spacing.xl) {
                header
                Spacer(minLength: 0)
                timer
                Spacer(minLength: 0)
                if !task.subtasks.isEmpty { subtasks }
                controls
            }
            .padding(Theme.Spacing.xl)
        }
        .onReceive(tick) { _ in
            guard isRunning else { return }
            elapsed += 1
        }
        .onDisappear { stopTimerOnly() }
    }

    private var header: some View {
        VStack(spacing: Theme.Spacing.s) {
            HStack {
                Button {
                    endSession(completed: false)
                    dismiss()
                } label: {
                    Image(systemName: "xmark")
                        .font(.headline)
                        .foregroundStyle(Theme.Colors.textSecondary)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel("Close")
                Spacer()
                SignalBadge(band: task.signalBand, score: task.signalScore)
            }

            Text(task.title)
                .font(Theme.Typography.title)
                .foregroundStyle(Theme.Colors.textPrimary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)

            if let project = task.project {
                Chip(title: project.name, symbolName: project.symbolName, token: project.colorToken)
            }

            // The "why", pulled straight from the goal it serves.
            if let goal = task.goal, !goal.motivation.isEmpty {
                Text("“\(goal.motivation)”")
                    .font(Theme.Typography.callout)
                    .foregroundStyle(Theme.Colors.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.top, Theme.Spacing.xs)
                    .fixedSize(horizontal: false, vertical: true)
            } else if let goal = task.goal {
                Label(goal.title, systemImage: "target")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
        }
    }

    private var timer: some View {
        VStack(spacing: Theme.Spacing.m) {
            ZStack {
                ProgressRing(
                    progress: progress,
                    size: 230,
                    lineWidth: 10,
                    token: task.signalBand.color
                )
                VStack(spacing: Theme.Spacing.xxs) {
                    Text(timeString)
                        .font(.system(size: 46, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(Theme.Colors.textPrimary)
                    Text(isRunning ? "in focus" : "ready")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textTertiary)
                }
            }

            if session == nil {
                DurationStepper(minutes: $plannedMinutes, title: "Aim for")
                    .frame(maxWidth: 220)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Focus timer")
        .accessibilityValue("\(Int(elapsed / 60)) minutes elapsed of \(Int(plannedMinutes))")
    }

    private var subtasks: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.s) {
            ForEach(task.subtasks.sorted { $0.sortOrder < $1.sortOrder }.prefix(4)) { subtask in
                Button {
                    subtask.isComplete.toggle()
                    subtask.completedAt = subtask.isComplete ? Date() : nil
                    Haptics.light()
                } label: {
                    HStack(spacing: Theme.Spacing.m) {
                        Image(systemName: subtask.isComplete ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(subtask.isComplete ? Theme.Colors.positive : Theme.Colors.textTertiary)
                        Text(subtask.title)
                            .font(Theme.Typography.callout)
                            .foregroundStyle(subtask.isComplete ? Theme.Colors.textTertiary : Theme.Colors.textPrimary)
                            .strikethrough(subtask.isComplete)
                        Spacer(minLength: 0)
                    }
                    .frame(minHeight: 44)
                }
                .buttonStyle(.plain)
            }
        }
    }

    private var controls: some View {
        VStack(spacing: Theme.Spacing.m) {
            Button(isRunning ? "Pause" : (session == nil ? "Start" : "Resume")) {
                isRunning ? pause() : start()
            }
            .buttonStyle(SoftButtonStyle(token: task.signalBand.color, isProminent: true))
            .frame(maxWidth: .infinity)

            Button("Done with this task") {
                finishTask()
            }
            .buttonStyle(SoftButtonStyle(token: .sage))
            .frame(maxWidth: .infinity)
            .disabled(session == nil && elapsed == 0)
        }
    }

    // MARK: - Timer state

    private var progress: Double {
        let planned = plannedMinutes * 60
        guard planned > 0 else { return 0 }
        return min(elapsed / planned, 1)
    }

    private var timeString: String {
        let total = Int(elapsed)
        return String(format: "%02d:%02d", total / 60, total % 60)
    }

    private func start() {
        if session == nil {
            let created = FocusSession(startedAt: Date(), plannedDuration: plannedMinutes * 60)
            created.task = task
            created.project = task.project
            context.insert(created)
            session = created
        }
        isRunning = true
        Haptics.light()
    }

    private func pause() {
        isRunning = false
        Haptics.light()
    }

    /// Leaving the screen stops the clock but keeps the session, so a session
    /// is never silently lost or silently left running.
    private func stopTimerOnly() {
        isRunning = false
    }

    private func endSession(completed: Bool) {
        guard let session, session.isRunning else { return }
        session.endedAt = Date()
        session.wasCompleted = completed

        guard session.duration >= 60 else { return }
        let award = GamificationService(context: context)
            .award(.focusSession(minutes: session.duration / 60))
        ActivityLog(context: context).record(
            .focusSessionCompleted,
            title: task.title,
            duration: session.duration,
            signalScore: task.signalScore,
            signalBand: task.signalBand,
            experience: award.amount,
            task: task
        )
    }

    private func finishTask() {
        endSession(completed: true)
        // Time actually spent replaces the estimate, which is what makes future
        // capacity planning get better rather than staying optimistic forever.
        let outcome = TaskService(context: context).complete(
            task,
            actualDuration: max(elapsed, session?.duration ?? 0)
        )
        Haptics.taskCompleted(isMeaningful: outcome.band.isMeaningful)
        if let celebration = Celebration.taskCompleted(outcome, title: task.title) {
            model.celebrate(celebration)
        }
        dismiss()
    }
}
