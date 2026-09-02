import SwiftUI
import SwiftData

/// The five destinations.
///
/// Chosen over a Today/Calendar/Projects/Progress/Inbox layout after walking
/// both through real use. Two things decided it:
///
/// * Capture has to be instant from anywhere, which a floating button does
///   better than a tab. Once capture is solved, the Inbox is somewhere you
///   *process* now and then — that belongs with the other planning rituals,
///   not in permanent residence on the tab bar.
/// * A full calendar tab is a lot of ground for something most people glance
///   at. Time blocking is an act of planning, so it lives inside Plan, and
///   Today carries the glance.
///
/// That frees a slot for Progress, which is where the product's whole argument
/// — activity is not the same thing as progress — actually gets made.
enum AppTab: String, CaseIterable, Identifiable {
    case today
    case plan
    case projects
    case progress
    case more

    var id: String { rawValue }

    var title: String {
        switch self {
        case .today: return "Today"
        case .plan: return "Plan"
        case .projects: return "Projects"
        case .progress: return "Progress"
        case .more: return "More"
        }
    }

    var symbolName: String {
        switch self {
        case .today: return "sun.max"
        case .plan: return "calendar"
        case .projects: return "folder"
        case .progress: return "chart.bar"
        case .more: return "ellipsis.circle"
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @Query private var profiles: [UserProfile]

    var body: some View {
        @Bindable var model = model

        Group {
            if let profile = profiles.first, profile.hasCompletedOnboarding {
                mainInterface
            } else {
                OnboardingView()
            }
        }
        .task {
            model.bootstrap()
            await model.notifications.refreshAccess()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { model.refreshIfDayChanged() }
        }
        .sheet(isPresented: $model.isShowingQuickCapture) {
            QuickCaptureView()
        }
        .sheet(isPresented: $model.isShowingSearch) {
            SearchView()
        }
        .overlay(alignment: .top) {
            if let celebration = model.pendingCelebration {
                CelebrationBanner(celebration: celebration) {
                    model.pendingCelebration = nil
                }
                .padding(.horizontal, Theme.Spacing.l)
                .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(Theme.Motion.standard, value: model.pendingCelebration)
    }

    private var mainInterface: some View {
        @Bindable var model = model

        return TabView(selection: $model.selectedTab) {
            ForEach(AppTab.allCases) { tab in
                destination(for: tab)
                    .tag(tab)
                    .tabItem {
                        Label(tab.title, systemImage: tab.symbolName)
                    }
            }
        }
        .overlay(alignment: .bottomTrailing) {
            QuickCaptureButton {
                model.isShowingQuickCapture = true
            }
            // Clear of the tab bar, reachable with a thumb.
            .padding(.trailing, Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xl + 44)
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            if model.isUsingFallbackStore {
                StoreWarningBanner()
            }
        }
    }

    @ViewBuilder
    private func destination(for tab: AppTab) -> some View {
        switch tab {
        case .today: TodayView()
        case .plan: PlanView()
        case .projects: ProjectsView()
        case .progress: ProgressDashboardView()
        case .more: MoreView()
        }
    }
}

/// Shown when the store on disk could not be opened. Never fail silently: the
/// user needs to know their work is not being saved.
struct StoreWarningBanner: View {
    var body: some View {
        HStack(spacing: Theme.Spacing.s) {
            Image(systemName: "exclamationmark.triangle.fill")
            Text("Running without saved data. Changes won't persist — please reinstall or contact support.")
                .font(Theme.Typography.caption)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(Color.white)
        .padding(Theme.Spacing.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(PaletteToken.peach.color)
        .accessibilityElement(children: .combine)
    }
}

/// A brief, quiet acknowledgement. Auto-dismisses so it never blocks the work.
struct CelebrationBanner: View {
    let celebration: Celebration
    let onDismiss: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            MascotView(size: 34, expression: celebration.expression)
            VStack(alignment: .leading, spacing: 2) {
                Text(celebration.title)
                    .font(Theme.Typography.cardTitle)
                    .foregroundStyle(Theme.Colors.textPrimary)
                Text(celebration.message)
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
                    .lineLimit(2)
            }
            Spacer(minLength: 0)
            if let experience = celebration.experience {
                Text("+\(experience)")
                    .font(Theme.Typography.metricSmall)
                    .foregroundStyle(PaletteToken.yellow.color)
            }
        }
        .padding(Theme.Spacing.m)
        .background(
            Theme.Colors.surface,
            in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous)
        )
        .shadow(color: Theme.Shadow.color, radius: 14, y: 4)
        .onTapGesture(perform: onDismiss)
        .task {
            try? await _Concurrency.Task.sleep(for: .seconds(3.2))
            onDismiss()
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isStaticText)
    }
}

struct QuickCaptureButton: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "plus")
                .font(.title2.weight(.semibold))
                .foregroundStyle(Color.white)
                .frame(width: 56, height: 56)
                .background(Circle().fill(Theme.Colors.accent))
                .shadow(color: Theme.Colors.accent.opacity(0.3), radius: 12, y: 4)
        }
        .accessibilityLabel("Quick capture")
        .accessibilityHint("Write something down without deciding where it goes")
    }
}
