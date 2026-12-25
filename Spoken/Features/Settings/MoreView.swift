import SwiftUI
import SwiftData
import SpokenKit

/// Everything that does not deserve a tab of its own.
struct MoreView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        NavigationStack {
            List {
                Section {
                    NavigationLink { PurchasesView() } label: {
                        Label("Purchases and costs", systemImage: "cart")
                    }
                    NavigationLink { IdentityListView(mode: .roles) } label: {
                        Label("Roles", systemImage: "person.2")
                    }
                    NavigationLink { IdentityListView(mode: .areas) } label: {
                        Label("Life areas", systemImage: "circle.hexagongrid")
                    }
                    NavigationLink { HabitsView() } label: {
                        Label("Routines", systemImage: "repeat")
                    }
                }

                Section {
                    NavigationLink { TaskListView(initialFilter: .all, titleOverride: "All tasks") } label: {
                        Label("All tasks", systemImage: "list.bullet")
                    }
                    NavigationLink { TaskListView(initialFilter: .someday, titleOverride: "Someday") } label: {
                        Label("Someday", systemImage: "moon.stars")
                    }
                    NavigationLink { TaskListView(initialFilter: .completed, titleOverride: "Completed") } label: {
                        Label("Completed", systemImage: "checkmark.circle")
                    }
                }

                Section {
                    Button {
                        model.isShowingSearch = true
                    } label: {
                        Label("Search", systemImage: "magnifyingglass")
                    }
                    NavigationLink { SettingsView() } label: {
                        Label("Settings", systemImage: "gearshape")
                    }
                }
            }
            .navigationTitle("More")
        }
    }
}

/// Roles and life areas share this screen — they behave identically and only
/// differ in what they mean.
struct IdentityListView: View {
    enum Mode { case roles, areas }

    let mode: Mode

    @Environment(\.modelContext) private var context
    @Query(sort: \Role.sortOrder) private var roles: [Role]
    @Query(sort: \LifeArea.sortOrder) private var areas: [LifeArea]

    @State private var isShowingEditor = false
    @State private var editingID: UUID?

    var body: some View {
        List {
            Section {
                if mode == .roles {
                    ForEach(roles) { role in
                        IdentityRow(
                            name: role.name,
                            symbolName: role.symbolName,
                            token: role.colorToken,
                            isOnWheel: role.isOnWheel,
                            weight: role.intendedWeight,
                            openCount: role.tasks.filter { $0.status.isOpen }.count
                        )
                        .onTapGesture { editingID = role.id; isShowingEditor = true }
                    }
                    .onDelete { offsets in
                        offsets.map { roles[$0] }.forEach(context.delete)
                    }
                } else {
                    ForEach(areas) { area in
                        IdentityRow(
                            name: area.name,
                            symbolName: area.symbolName,
                            token: area.colorToken,
                            isOnWheel: area.isOnWheel,
                            weight: area.intendedWeight,
                            openCount: area.tasks.filter { $0.status.isOpen }.count
                        )
                        .onTapGesture { editingID = area.id; isShowingEditor = true }
                    }
                    .onDelete { offsets in
                        offsets.map { areas[$0] }.forEach(context.delete)
                    }
                }
            } footer: {
                Text(mode == .roles
                     ? "Roles are the responsibilities you carry. Weights say how much of your attention each one is meant to get — they don't have to add up to 100."
                     : "Life areas are what you want to develop. Weights say how much of your attention each one is meant to get.")
            }
        }
        .navigationTitle(mode == .roles ? "Roles" : "Life areas")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { editingID = nil; isShowingEditor = true } label: { Image(systemName: "plus") }
                    .accessibilityLabel(mode == .roles ? "Add a role" : "Add a life area")
            }
        }
        .sheet(isPresented: $isShowingEditor) {
            IdentityEditorView(mode: mode, editingID: editingID)
        }
    }
}

struct IdentityRow: View {
    let name: String
    let symbolName: String
    let token: PaletteToken
    let isOnWheel: Bool
    let weight: Double
    let openCount: Int

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            Image(systemName: symbolName)
                .foregroundStyle(token.color)
                .frame(width: 28)
            VStack(alignment: .leading, spacing: 1) {
                Text(name)
                    .font(Theme.Typography.callout)
                    .foregroundStyle(Theme.Colors.textPrimary)
                Text(openCount == 1 ? "1 open task" : "\(openCount) open tasks")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
            }
            Spacer(minLength: 0)
            if isOnWheel {
                Text("\(Int(weight))")
                    .font(Theme.Typography.caption)
                    .monospacedDigit()
                    .foregroundStyle(Theme.Colors.textSecondary)
                Image(systemName: "circle.hexagongrid")
                    .font(.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
            }
        }
        .frame(minHeight: 48)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

struct IdentityEditorView: View {
    let mode: IdentityListView.Mode
    let editingID: UUID?

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query private var roles: [Role]
    @Query private var areas: [LifeArea]

    @State private var name = ""
    @State private var detail = ""
    @State private var symbolName = "person"
    @State private var token: PaletteToken = .blue
    @State private var isOnWheel = true
    @State private var weight: Double = 10

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Name", text: $name)
                    TextField("What does it mean to you?", text: $detail, axis: .vertical)
                        .lineLimit(1...3)
                }
                Section("Look") {
                    PaletteTokenPicker(token: $token)
                    SymbolPicker(symbolName: $symbolName, token: token)
                }
                Section {
                    Toggle("Show on my wheel", isOn: $isOnWheel)
                    if isOnWheel {
                        VStack(alignment: .leading) {
                            Text("Intended share: \(Int(weight))")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                            Slider(value: $weight, in: 1...50, step: 1)
                        }
                    }
                } footer: {
                    Text("Weights are relative. If one is 30 and another is 15, the first is meant to get twice the attention.")
                }
            }
            .navigationTitle(editingID == nil ? "New" : "Edit")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .fontWeight(.semibold)
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear(perform: load)
        }
    }

    private func load() {
        symbolName = mode == .roles ? "person" : "circle.hexagongrid"
        token = mode == .roles ? .blue : .sage

        guard let editingID else { return }
        if mode == .roles, let role = roles.first(where: { $0.id == editingID }) {
            name = role.name
            detail = role.detail
            symbolName = role.symbolName
            token = role.colorToken
            isOnWheel = role.isOnWheel
            weight = role.intendedWeight
        } else if let area = areas.first(where: { $0.id == editingID }) {
            name = area.name
            detail = area.detail
            symbolName = area.symbolName
            token = area.colorToken
            isOnWheel = area.isOnWheel
            weight = area.intendedWeight
        }
    }

    private func save() {
        if mode == .roles {
            let role = editingID.flatMap { id in roles.first { $0.id == id } } ?? {
                let created = Role(name: name)
                created.sortOrder = roles.count
                context.insert(created)
                return created
            }()
            role.name = name
            role.detail = detail
            role.symbolName = symbolName
            role.colorToken = token
            role.isOnWheel = isOnWheel
            role.intendedWeight = weight
        } else {
            let area = editingID.flatMap { id in areas.first { $0.id == id } } ?? {
                let created = LifeArea(name: name)
                created.sortOrder = areas.count
                context.insert(created)
                return created
            }()
            area.name = name
            area.detail = detail
            area.symbolName = symbolName
            area.colorToken = token
            area.isOnWheel = isOnWheel
            area.intendedWeight = weight
        }
        try? context.save()
        Haptics.light()
        dismiss()
    }
}

/// Routines, tracked by consistency. Nothing here is ever overdue.
struct HabitsView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Habit.sortOrder) private var habits: [Habit]
    @State private var newTitle = ""

    var body: some View {
        List {
            if habits.isEmpty {
                Section {
                    Text("Routines are the things you want to keep up rather than finish. They never go overdue and they never nag.")
                        .font(Theme.Typography.callout)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
            }

            Section {
                ForEach(habits.filter(\.isActive)) { habit in
                    HabitRow(habit: habit) { toggle(habit) }
                }
                .onDelete { offsets in
                    offsets.map { habits.filter(\.isActive)[$0] }.forEach(context.delete)
                }
            }

            Section {
                HStack {
                    TextField("Add a routine", text: $newTitle)
                        .onSubmit(add)
                    Button("Add", action: add)
                        .disabled(newTitle.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
        .navigationTitle("Routines")
    }

    private func add() {
        let trimmed = newTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let habit = Habit(title: trimmed)
        habit.sortOrder = habits.count
        context.insert(habit)
        newTitle = ""
        Haptics.light()
    }

    private func toggle(_ habit: Habit) {
        let today = Date()
        if let existing = habit.completions.first(where: { Calendar.current.isDate($0.completedAt, inSameDayAs: today) }) {
            habit.completions.removeAll { $0.id == existing.id }
            context.delete(existing)
            return
        }

        let completion = HabitCompletion(completedAt: today)
        completion.habit = habit
        habit.completions.append(completion)

        let streakLength = habit.completionCount(in: DayMath().week(containing: today))
        let award = GamificationService(context: context)
            .award(.habitCompleted(streakLength: streakLength))
        ActivityLog(context: context).record(
            .habitCompleted,
            title: habit.title,
            experience: award.amount,
            spokeIDs: [habit.role?.id, habit.area?.id].compactMap { $0 }
        )
        Haptics.taskCompleted(isMeaningful: true)
    }
}

struct HabitRow: View {
    let habit: Habit
    let onToggle: () -> Void

    private var isDoneToday: Bool { habit.isComplete(on: Date()) }

    private var thisWeek: Int {
        habit.completionCount(in: DayMath().week(containing: Date()))
    }

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            Button(action: onToggle) {
                Image(systemName: isDoneToday ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(isDoneToday ? habit.colorToken.color : Theme.Colors.textTertiary)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .frame(width: 28)

            VStack(alignment: .leading, spacing: 1) {
                Text(habit.title)
                    .font(Theme.Typography.callout)
                    .foregroundStyle(Theme.Colors.textPrimary)
                Text("\(thisWeek) of \(habit.targetPerPeriod) this week")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
            }
            Spacer(minLength: 0)
            ProgressRing(
                progress: Double(thisWeek) / Double(max(1, habit.targetPerPeriod)),
                size: 28,
                lineWidth: 3,
                token: habit.colorToken
            )
        }
        .frame(minHeight: 48)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(habit.title), \(thisWeek) of \(habit.targetPerPeriod) this week")
    }
}
