import SwiftUI
import SwiftData
import SpokenKit

/// Onboarding teaches the idea by having the user do it once, with presets
/// doing most of the typing. Every step is skippable, and the whole thing can
/// be skipped outright — a first run that feels like a form is a first run
/// people abandon.
struct OnboardingView: View {
    @Environment(\.modelContext) private var context
    @Environment(NotificationService.self) private var notificationService
    @Environment(CalendarService.self) private var calendarService

    @State private var step = 0
    @State private var name = ""
    @State private var selectedRoles: Set<String> = ["Partner", "Professional"]
    @State private var selectedAreas: Set<String> = ["Physical", "Financial"]
    @State private var projectNames: [String] = ["", ""]
    @State private var goalTitle = ""
    @State private var goalMotivation = ""
    @State private var rhythm: PlanningRhythm = .dailyAndWeekly

    private let roleOptions = [
        "Partner", "Parent", "Friend", "Son or daughter", "Professional",
        "Manager", "Entrepreneur", "Student", "Volunteer", "Creator"
    ]
    private let areaOptions = [
        "Physical", "Mental", "Spiritual", "Social",
        "Educational", "Financial", "Emotional", "Creative"
    ]

    private let stepCount = 6

    var body: some View {
        VStack(spacing: 0) {
            progressBar

            TabView(selection: $step) {
                welcome.tag(0)
                rolesStep.tag(1)
                areasStep.tag(2)
                projectsStep.tag(3)
                goalStep.tag(4)
                rhythmStep.tag(5)
            }
            .tabViewStyle(.page(indexDisplayMode: .never))

            controls
        }
        .background(Theme.Colors.background)
    }

    private var progressBar: some View {
        HStack(spacing: Theme.Spacing.xs) {
            ForEach(0..<stepCount, id: \.self) { index in
                Capsule()
                    .fill(index <= step ? Theme.Colors.accent : Theme.Colors.separator)
                    .frame(height: 3)
            }
        }
        .padding(.horizontal, Theme.Spacing.l)
        .padding(.top, Theme.Spacing.l)
        .accessibilityElement()
        .accessibilityLabel("Step \(step + 1) of \(stepCount)")
    }

    // MARK: - Steps

    private var welcome: some View {
        stepScaffold(
            title: "Most of us have more to do than time to do it",
            message: "Spoken helps you tell the difference between work that moves something real forward and work that just feels productive. It takes a few minutes to set up, and you can change any of it later."
        ) {
            VStack(spacing: Theme.Spacing.l) {
                MascotView(size: 72, expression: .calm)
                TextField("What should we call you?", text: $name)
                    .font(Theme.Typography.title)
                    .multilineTextAlignment(.center)
                    .textFieldStyle(.plain)
                    .padding(Theme.Spacing.m)
                    .background(Theme.Colors.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
            }
        }
    }

    private var rolesStep: some View {
        stepScaffold(
            title: "Which hats do you wear?",
            message: "Roles are the responsibilities you carry. Pick the ones that feel true — you can add your own later."
        ) {
            selectionGrid(options: roleOptions, selected: $selectedRoles)
        }
    }

    private var areasStep: some View {
        stepScaffold(
            title: "What do you want to keep developing?",
            message: "Life areas are the parts of yourself you'd like to keep growing, rather than jobs to finish."
        ) {
            selectionGrid(options: areaOptions, selected: $selectedAreas)
        }
    }

    private var projectsStep: some View {
        stepScaffold(
            title: "What are you working on right now?",
            message: "A project is anything with several steps and an end in sight. Two is plenty to start."
        ) {
            VStack(spacing: Theme.Spacing.m) {
                ForEach(projectNames.indices, id: \.self) { index in
                    TextField("Project \(index + 1)", text: $projectNames[index])
                        .padding(Theme.Spacing.m)
                        .background(Theme.Colors.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
                }
            }
        }
    }

    private var goalStep: some View {
        stepScaffold(
            title: "What outcome would make this year feel worthwhile?",
            message: "Goals are results rather than actions. The reason behind one matters more than the wording."
        ) {
            VStack(spacing: Theme.Spacing.m) {
                TextField("The outcome", text: $goalTitle, axis: .vertical)
                    .lineLimit(1...3)
                    .padding(Theme.Spacing.m)
                    .background(Theme.Colors.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
                TextField("Why it matters", text: $goalMotivation, axis: .vertical)
                    .lineLimit(2...4)
                    .padding(Theme.Spacing.m)
                    .background(Theme.Colors.surface, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
            }
        }
    }

    private var rhythmStep: some View {
        stepScaffold(
            title: "How often do you want to plan?",
            message: "You can change this whenever it stops fitting."
        ) {
            VStack(spacing: Theme.Spacing.m) {
                ForEach(PlanningRhythm.allCases, id: \.self) { option in
                    Button {
                        rhythm = option
                        Haptics.selection()
                    } label: {
                        Card(padding: Theme.Spacing.m) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(option.title)
                                        .font(Theme.Typography.cardTitle)
                                        .foregroundStyle(Theme.Colors.textPrimary)
                                    Text(option.detail)
                                        .font(Theme.Typography.caption)
                                        .foregroundStyle(Theme.Colors.textSecondary)
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                                Spacer(minLength: 0)
                                Image(systemName: rhythm == option ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(rhythm == option ? Theme.Colors.accent : Theme.Colors.textTertiary)
                            }
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(rhythm == option ? .isSelected : [])
                }
            }
        }
    }

    // MARK: - Scaffolding

    private func stepScaffold<Content: View>(
        title: String,
        message: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.l) {
                Text(title)
                    .font(Theme.Typography.largeTitle)
                    .foregroundStyle(Theme.Colors.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                Text(message)
                    .font(Theme.Typography.body)
                    .foregroundStyle(Theme.Colors.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                content()
            }
            .padding(Theme.Spacing.l)
        }
    }

    private func selectionGrid(options: [String], selected: Binding<Set<String>>) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 130), spacing: Theme.Spacing.s)], spacing: Theme.Spacing.s) {
            ForEach(options, id: \.self) { option in
                Button {
                    selected.wrappedValue.formSymmetricDifference([option])
                    Haptics.selection()
                } label: {
                    Text(option)
                        .font(Theme.Typography.callout)
                        .foregroundStyle(selected.wrappedValue.contains(option) ? Color.white : Theme.Colors.textPrimary)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 48)
                        .background(
                            RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous)
                                .fill(selected.wrappedValue.contains(option) ? Theme.Colors.accent : Theme.Colors.surface)
                        )
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected.wrappedValue.contains(option) ? .isSelected : [])
            }
        }
    }

    private var controls: some View {
        HStack {
            if step > 0 {
                Button("Back") {
                    withAnimation(Theme.Motion.standard) { step -= 1 }
                }
                .buttonStyle(SoftButtonStyle(token: .slate))
            }
            Spacer()
            Button(step == stepCount - 1 ? "Start" : "Next") {
                if step == stepCount - 1 {
                    finish()
                } else {
                    withAnimation(Theme.Motion.standard) { step += 1 }
                }
            }
            .buttonStyle(SoftButtonStyle(isProminent: true))
        }
        .overlay(alignment: .center) {
            if step < stepCount - 1 {
                Button("Skip setup") { finish() }
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
            }
        }
        .padding(Theme.Spacing.l)
    }

    // MARK: - Finishing

    private func finish() {
        let bootstrap = AppBootstrap(context: context)
        let profile = bootstrap.ensureProfile()
        profile.displayName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        profile.planningRhythm = rhythm
        profile.hasCompletedOnboarding = true

        // Even weights to start. The user tunes them once they have seen a week
        // of real data, which is the only point at which the question is
        // answerable.
        for (index, role) in selectedRoles.sorted().enumerated() {
            let created = Role(name: role, symbolName: "person", colorToken: token(at: index), intendedWeight: 10, sortOrder: index)
            context.insert(created)
        }
        for (index, area) in selectedAreas.sorted().enumerated() {
            let created = LifeArea(
                name: area,
                symbolName: "circle.hexagongrid",
                colorToken: token(at: index + selectedRoles.count),
                intendedWeight: 10,
                sortOrder: index
            )
            context.insert(created)
        }
        for (index, projectName) in projectNames.enumerated() {
            let trimmed = projectName.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { continue }
            let project = Project(name: trimmed, colorToken: token(at: index), priority: .high)
            context.insert(project)
        }

        let trimmedGoal = goalTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedGoal.isEmpty {
            let goal = Goal(
                title: trimmedGoal,
                motivation: goalMotivation.trimmingCharacters(in: .whitespacesAndNewlines),
                priority: .critical
            )
            context.insert(goal)
        }

        bootstrap.run()
        Haptics.milestone()
    }

    private func token(at index: Int) -> PaletteToken {
        let tokens = PaletteToken.allCases
        return tokens[index % tokens.count]
    }
}
