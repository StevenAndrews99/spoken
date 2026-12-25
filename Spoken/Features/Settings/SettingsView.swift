import SwiftUI
import SwiftData
import SpokenKit

struct SettingsView: View {
    @Environment(\.modelContext) private var context
    @Environment(CalendarService.self) private var calendarService
    @Environment(NotificationService.self) private var notificationService

    @Query private var profiles: [UserProfile]
    @Query private var preferences: [NotificationPreference]

    @State private var isRequestingNotifications = false

    private var profile: UserProfile? { profiles.first }

    var body: some View {
        Form {
            if let profile {
                Section("You") {
                    TextField("Name", text: Binding(
                        get: { profile.displayName },
                        set: { profile.displayName = $0 }
                    ))
                    Picker("Planning rhythm", selection: Binding(
                        get: { profile.planningRhythm },
                        set: { profile.planningRhythm = $0 }
                    )) {
                        ForEach(PlanningRhythm.allCases, id: \.self) { Text($0.title).tag($0) }
                    }
                    Toggle("Show the mascot", isOn: Binding(
                        get: { profile.showsMascot },
                        set: { profile.showsMascot = $0 }
                    ))
                }

                Section {
                    Stepper("Day starts at \(profile.workingDayStartHour):00", value: Binding(
                        get: { profile.workingDayStartHour },
                        set: { profile.workingDayStartHour = min($0, profile.workingDayEndHour - 1) }
                    ), in: 0...22)
                    Stepper("Day ends at \(profile.workingDayEndHour):00", value: Binding(
                        get: { profile.workingDayEndHour },
                        set: { profile.workingDayEndHour = max($0, profile.workingDayStartHour + 1) }
                    ), in: 1...23)
                } header: {
                    Text("Working hours")
                } footer: {
                    Text("Used to work out how much of your day is genuinely free before suggesting work.")
                }
            }

            Section {
                switch calendarService.access {
                case .full:
                    Label("Connected", systemImage: "checkmark.circle.fill")
                        .foregroundStyle(Theme.Colors.positive)
                case .writeOnly:
                    Label("Can add events, but not read your day", systemImage: "exclamationmark.circle")
                case .denied, .restricted:
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        Label("Off", systemImage: "xmark.circle")
                        Text("Turn it on in Settings › Privacy › Calendars.")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                    }
                case .notDetermined:
                    Button("Connect calendar") {
                        _Concurrency.Task { await calendarService.requestAccess() }
                    }
                }
            } header: {
                Text("Calendar")
            } footer: {
                Text("Spoken reads your calendars to see how much time you actually have. Nothing leaves your device, and events are only created when you ask.")
            }

            Section {
                if notificationService.access.isAllowed {
                    ForEach(preferences.sorted { $0.kindRaw < $1.kindRaw }) { preference in
                        NotificationPreferenceRow(preference: preference)
                    }
                } else {
                    Button(isRequestingNotifications ? "Asking…" : "Turn on reminders") {
                        isRequestingNotifications = true
                        _Concurrency.Task {
                            await notificationService.requestAccess()
                            await notificationService.rescheduleAll(context: context)
                            isRequestingNotifications = false
                        }
                    }
                    .disabled(isRequestingNotifications)
                }
            } header: {
                Text("Reminders")
            } footer: {
                Text("Only planning prompts are on to start with. Everything else is opt in — an app that pings about everything has become the noise.")
            }

            Section {
                NavigationLink("How signal is scored") { SignalWeightsView() }
            }

            Section {
                Text("Everything you write stays on this device. There is no account, no analytics and nothing is sold.")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
            } header: {
                Text("Privacy")
            }
        }
        .navigationTitle("Settings")
        .onChange(of: preferences.map(\.isEnabled)) { _, _ in
            _Concurrency.Task { await notificationService.rescheduleAll(context: context) }
        }
    }
}

struct NotificationPreferenceRow: View {
    @Bindable var preference: NotificationPreference

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Toggle(preference.kind.title, isOn: $preference.isEnabled)
            Text(preference.kind.detail)
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
            if preference.isEnabled, preference.kind.isWeekly || preference.kind == .dailyPlanning {
                HStack {
                    if preference.kind.isWeekly {
                        Picker("Day", selection: $preference.weekday) {
                            ForEach(1...7, id: \.self) { weekday in
                                Text(RecurrenceRule.weekdayName(weekday) ?? "").tag(weekday)
                            }
                        }
                        .pickerStyle(.menu)
                    }
                    Stepper("at \(preference.hour):00", value: $preference.hour, in: 0...23)
                }
                .font(Theme.Typography.caption)
            }
        }
        .padding(.vertical, Theme.Spacing.xxs)
    }
}

/// Lets the user retune the engine, and explains what each dial does.
///
/// Exposing the weights is a deliberate choice. The score drives what the app
/// puts in front of someone every morning; if they disagree with how it thinks,
/// they should be able to say so rather than fight it.
struct SignalWeightsView: View {
    @Environment(\.modelContext) private var context
    @Query private var profiles: [UserProfile]

    @State private var weights = SignalWeights.default

    var body: some View {
        Form {
            Section {
                Text("Signal scores come from these factors. Move a slider to change how much it counts.")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
            }

            Section("How much each factor counts") {
                weightSlider("Strategic alignment", value: $weights.alignment)
                weightSlider("Importance", value: $weights.importance)
                weightSlider("Urgency", value: $weights.urgency)
                weightSlider("Unlocks other work", value: $weights.leverage)
                weightSlider("Someone is waiting", value: $weights.dependency)
                weightSlider("Effort", value: $weights.effort)
                weightSlider("Keeps getting pushed", value: $weights.staleness)
            }

            Section {
                VStack(alignment: .leading) {
                    Text("Urgency floor: \(Format.percent(weights.urgencyImportanceFloor))")
                        .font(Theme.Typography.caption)
                    Slider(value: $weights.urgencyImportanceFloor, in: 0...1, step: 0.05)
                }
            } header: {
                Text("Deadlines versus importance")
            } footer: {
                Text("How much urgency still counts when something barely matters. At 40%, a trivial task due today keeps only 40% of its urgency — which is what stops deadlines steamrolling work that matters more.")
            }

            Section {
                Button("Reset to defaults") {
                    weights = .default
                    save()
                }
            }
        }
        .navigationTitle("Signal")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { weights = profiles.first?.signalWeights ?? .default }
        .onDisappear(perform: save)
    }

    private func weightSlider(_ title: String, value: Binding<Double>) -> some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            HStack {
                Text(title).font(Theme.Typography.callout)
                Spacer()
                Text(Format.percent(value.wrappedValue / max(0.01, weights.totalWeight)))
                    .font(Theme.Typography.caption)
                    .monospacedDigit()
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
            Slider(value: value, in: 0...0.5, step: 0.01)
        }
    }

    private func save() {
        guard let profile = profiles.first else { return }
        profile.signalWeights = weights
        // The change has to reach every score, or the sliders would appear to
        // do nothing until the next launch.
        SignalService(weights: weights).refreshAll(in: context)
        try? context.save()
    }
}
