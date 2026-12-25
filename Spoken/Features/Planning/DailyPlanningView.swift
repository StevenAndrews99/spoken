import SwiftUI
import SwiftData
import SpokenKit

/// Daily planning, kept to under a minute.
///
/// The app has already done the reading — what is due, what is high signal,
/// what has slipped — so the only thing asked of the user is a decision. A
/// planning ritual that takes five minutes stops happening by Wednesday.
struct DailyPlanningView: View {
    @Environment(\.modelContext) private var context
    @Environment(AppModel.self) private var model
    @Environment(CalendarService.self) private var calendarService
    @Environment(\.dismiss) private var dismiss

    @Query private var allTasks: [TaskItem]

    @State private var plan: DailyPlan?
    @State private var selected: [UUID] = []
    @State private var intention = ""
    @State private var capacity: CapacityReport?
    @State private var suggestions: [TaskItem] = []

    private var chosen: [TaskItem] {
        selected.compactMap { id in allTasks.first { $0.id == id } }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                header
                bigThreeSection
                suggestionSection
                restSection
            }
            .padding(Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xxxl)
        }
        .background(Theme.Colors.background)
        .navigationTitle("Today's plan")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Done", action: save).fontWeight(.semibold)
            }
        }
        .task { load() }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            Text(Format.longDate(Date()))
                .font(Theme.Typography.title)
                .foregroundStyle(Theme.Colors.textPrimary)

            if let capacity {
                CapacityNotice(report: capacity)
            }

            TextField("Today's intention (optional)", text: $intention, axis: .vertical)
                .font(Theme.Typography.body)
                .lineLimit(1...3)
                .padding(Theme.Spacing.m)
                .background(Theme.Colors.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
        }
    }

    private var bigThreeSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(
                title: "Today's Big 3",
                subtitle: chosen.isEmpty ? "Pick up to three" : "\(Format.duration(chosen.reduce(0) { $0 + $1.effectiveDuration })) in total"
            )

            if chosen.isEmpty {
                Card {
                    Text("Choose from below, or leave it empty — some days genuinely don't need three.")
                        .font(Theme.Typography.callout)
                        .foregroundStyle(Theme.Colors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            } else {
                ForEach(Array(chosen.enumerated()), id: \.element.id) { index, task in
                    Card(padding: Theme.Spacing.m) {
                        HStack(spacing: Theme.Spacing.m) {
                            Text("\(index + 1)")
                                .font(Theme.Typography.metricSmall)
                                .foregroundStyle(Theme.Colors.accent)
                                .frame(width: 24)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(task.title)
                                    .font(Theme.Typography.callout)
                                    .foregroundStyle(Theme.Colors.textPrimary)
                                if let project = task.project {
                                    Text(project.name)
                                        .font(Theme.Typography.caption)
                                        .foregroundStyle(Theme.Colors.textSecondary)
                                }
                            }
                            Spacer(minLength: 0)
                            Button {
                                selected.removeAll { $0 == task.id }
                                Haptics.light()
                            } label: {
                                Image(systemName: "minus.circle")
                                    .foregroundStyle(Theme.Colors.textTertiary)
                                    .frame(width: 44, height: 44)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Remove \(task.title)")
                        }
                    }
                }
            }
        }
    }

    private var suggestionSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Worth considering", subtitle: "Ranked by signal")
            Card(padding: Theme.Spacing.m) {
                VStack(spacing: 0) {
                    ForEach(suggestions.filter { !selected.contains($0.id) }.prefix(8)) { task in
                        Button {
                            guard selected.count < 3 else {
                                Haptics.warning()
                                return
                            }
                            selected.append(task.id)
                            Haptics.selection()
                        } label: {
                            HStack {
                                TaskRow(task: task, showsSignal: true)
                                Image(systemName: "plus.circle")
                                    .foregroundStyle(Theme.Colors.accent)
                            }
                        }
                        .buttonStyle(.plain)
                        .disabled(selected.count >= 3)
                    }
                }
            }
        }
    }

    /// Choosing to rest is planning, not the absence of it.
    private var restSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            Button {
                guard let plan else { return }
                PlanningService(context: context).markIntentionalRestDay(plan)
                Haptics.light()
                dismiss()
            } label: {
                Label("Set today aside", systemImage: "moon.zzz")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(SoftButtonStyle(token: .mint))

            Text("Rest days keep your streak. They're a choice, not a gap.")
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
                .frame(maxWidth: .infinity, alignment: .center)
        }
    }

    private func load() {
        let planning = PlanningService(context: context)
        let created = planning.dailyPlan(for: Date(), createIfMissing: true)
        plan = created
        intention = created?.intention ?? ""
        selected = created?.bigThree.map(\.id) ?? []

        let profile = AppBootstrap(context: context).ensureProfile()
        let open = allTasks.filter { $0.status.isOpen && !$0.isSomeday && !$0.isBlocked }
        suggestions = open.sorted { $0.signalScore > $1.signalScore }

        let today = DayMath().today()
        capacity = planning.capacity(
            for: Date(),
            plannedDurations: chosen.map(\.effectiveDuration),
            externalBusy: calendarService.busyBlocks(in: today),
            workingHours: profile.workingDayStartHour...profile.workingDayEndHour
        )
    }

    private func save() {
        guard let plan else { return dismiss() }
        let planning = PlanningService(context: context)
        plan.intention = intention
        planning.setBigThree(chosen, on: plan)
        let award = planning.completeDailyPlan(plan)
        try? context.save()

        if award.didLevelUp {
            model.celebrate(Celebration(
                title: "Level \(award.newLevel)",
                message: "Planning counts too.",
                experience: award.amount
            ))
        }
        Haptics.light()
        dismiss()
    }
}
