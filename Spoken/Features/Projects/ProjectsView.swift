import SwiftUI
import SwiftData
import SpokenKit

/// Projects and goals, side by side.
///
/// They share a tab because they answer the same question from two directions:
/// a project is what you are doing, a goal is what you are doing it for. Split
/// across separate tabs they stop referring to each other.
struct ProjectsView: View {
    enum Segment: String, CaseIterable {
        case projects, goals
        var title: String { self == .projects ? "Projects" : "Goals" }
    }

    @Environment(\.modelContext) private var context
    @Query(sort: \Project.sortOrder) private var projects: [Project]
    @Query(sort: \Goal.createdAt, order: .reverse) private var goals: [Goal]

    @State private var segment: Segment = .projects
    @State private var isShowingNewProject = false
    @State private var isShowingNewGoal = false
    @State private var showsArchived = false

    private var visibleProjects: [Project] {
        projects
            .filter { showsArchived ? true : $0.status.isOpen }
            .sorted { $0.momentumScore > $1.momentumScore }
    }

    private var visibleGoals: [Goal] {
        goals.filter { showsArchived ? true : $0.status.isOpen }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: Theme.Spacing.l) {
                    Picker("View", selection: $segment) {
                        ForEach(Segment.allCases, id: \.self) { Text($0.title).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, Theme.Spacing.l)

                    if segment == .projects {
                        projectList
                    } else {
                        goalList
                    }
                }
                .padding(.vertical, Theme.Spacing.l)
                .padding(.bottom, Theme.Spacing.xxxl * 2)
            }
            .background(Theme.Colors.background)
            .navigationTitle(segment.title)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("New project", systemImage: "folder.badge.plus") { isShowingNewProject = true }
                        Button("New goal", systemImage: "target") { isShowingNewGoal = true }
                        Divider()
                        Toggle("Show archived", isOn: $showsArchived)
                    } label: {
                        Image(systemName: "plus")
                    }
                }
            }
            .sheet(isPresented: $isShowingNewProject) { ProjectEditorView(project: nil) }
            .sheet(isPresented: $isShowingNewGoal) { GoalEditorView(goal: nil) }
        }
    }

    private var projectList: some View {
        VStack(spacing: Theme.Spacing.m) {
            if visibleProjects.isEmpty {
                EmptyStateView(
                    symbolName: "folder",
                    title: "No projects yet",
                    message: "A project is anything with more than one step and an end in sight.",
                    actionTitle: "Start one",
                    action: { isShowingNewProject = true },
                    showsMascot: true
                )
            } else {
                ForEach(visibleProjects) { project in
                    NavigationLink {
                        ProjectDashboardView(project: project)
                    } label: {
                        ProjectSummaryCard(project: project)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .padding(.horizontal, Theme.Spacing.l)
    }

    private var goalList: some View {
        VStack(spacing: Theme.Spacing.m) {
            if visibleGoals.isEmpty {
                EmptyStateView(
                    symbolName: "target",
                    title: "No goals yet",
                    message: "What outcome are you working toward? Goals are results, not tasks.",
                    actionTitle: "Set one",
                    action: { isShowingNewGoal = true },
                    showsMascot: true
                )
            } else {
                ForEach(visibleGoals) { goal in
                    NavigationLink {
                        GoalDetailView(goal: goal)
                    } label: {
                        GoalCard(goal: goal)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .padding(.horizontal, Theme.Spacing.l)
    }
}

struct ProjectSummaryCard: View {
    let project: Project

    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                HStack(spacing: Theme.Spacing.m) {
                    Image(systemName: project.symbolName)
                        .font(.title3)
                        .foregroundStyle(project.colorToken.color)
                        .frame(width: 36, height: 36)
                        .background(project.colorToken.soft, in: RoundedRectangle(cornerRadius: Theme.Radius.small, style: .continuous))

                    VStack(alignment: .leading, spacing: 2) {
                        Text(project.name)
                            .font(Theme.Typography.cardTitle)
                            .foregroundStyle(Theme.Colors.textPrimary)
                        if let target = project.targetDate {
                            Text("Target \(Format.relativeDay(target))")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                        }
                    }
                    Spacer(minLength: 0)
                    MomentumIndicator(state: project.momentumState, showsLabel: false)
                }

                ProgressBar(progress: project.taskProgress, token: project.colorToken)

                HStack(spacing: Theme.Spacing.m) {
                    Text("\(project.openTasks.count) open")
                    if !project.kpis.isEmpty {
                        Text("\(project.kpis.count) tracked")
                    }
                    if let milestone = project.nextMilestone {
                        Text("Next: \(milestone.title)")
                            .lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

struct GoalCard: View {
    let goal: Goal

    var body: some View {
        Card {
            HStack(spacing: Theme.Spacing.l) {
                ProgressRing(
                    progress: goal.progress,
                    size: 54,
                    token: goal.colorToken,
                    label: Format.percent(goal.progress)
                )
                VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                    Text(goal.title)
                        .font(Theme.Typography.cardTitle)
                        .foregroundStyle(Theme.Colors.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    if let target = goal.targetDate {
                        Text("By \(Format.relativeDay(target))")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                    }
                    if let value = goal.targetValue {
                        Text("\(Format.metric(goal.currentValue ?? 0)) of \(Format.metric(value, unit: goal.unit))")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textTertiary)
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
