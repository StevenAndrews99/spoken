import SwiftUI
import SwiftData
import SpokenKit

/// The planning hub: the rituals in one place, with the state of each visible
/// at a glance so the user knows what is outstanding without opening anything.
struct PlanView: View {
    @Environment(\.modelContext) private var context
    @Query(filter: #Predicate<CaptureItem> { $0.processedAt == nil }) private var inbox: [CaptureItem]

    @State private var dailyPlan: DailyPlan?
    @State private var weeklyPlan: WeeklyPlan?
    @State private var review: WeeklyReview?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: Theme.Spacing.l) {
                    if !inbox.isEmpty {
                        NavigationLink { InboxView() } label: {
                            PlanCard(
                                symbolName: "tray.full",
                                title: "Sort the inbox",
                                subtitle: "\(inbox.count) waiting",
                                token: .lavender,
                                isDone: false
                            )
                        }
                        .buttonStyle(.plain)
                    }

                    NavigationLink { DailyPlanningView() } label: {
                        PlanCard(
                            symbolName: "sun.max",
                            title: "Plan today",
                            subtitle: dailySubtitle,
                            token: .blue,
                            isDone: dailyPlan?.isComplete ?? false
                        )
                    }
                    .buttonStyle(.plain)

                    NavigationLink { WeeklyPlanningView() } label: {
                        PlanCard(
                            symbolName: "calendar",
                            title: "Plan the week",
                            subtitle: weeklySubtitle,
                            token: .sage,
                            isDone: weeklyPlan?.isComplete ?? false
                        )
                    }
                    .buttonStyle(.plain)

                    NavigationLink { WeeklyReviewView() } label: {
                        PlanCard(
                            symbolName: "chart.bar.doc.horizontal",
                            title: "Review the week",
                            subtitle: reviewSubtitle,
                            token: .peach,
                            isDone: review?.isComplete ?? false
                        )
                    }
                    .buttonStyle(.plain)

                    NavigationLink { TimeBlockingView() } label: {
                        PlanCard(
                            symbolName: "square.grid.2x2",
                            title: "Block out time",
                            subtitle: "Give the important things a slot",
                            token: .clay,
                            isDone: false
                        )
                    }
                    .buttonStyle(.plain)

                    NavigationLink { NoiseFilterView() } label: {
                        PlanCard(
                            symbolName: "waveform.slash",
                            title: "Sort quieter work",
                            subtitle: "Decide what isn't for now",
                            token: .slate,
                            isDone: false
                        )
                    }
                    .buttonStyle(.plain)
                }
                .padding(Theme.Spacing.l)
                .padding(.bottom, Theme.Spacing.xxxl * 2)
            }
            .background(Theme.Colors.background)
            .navigationTitle("Plan")
            .task { load() }
        }
    }

    private func load() {
        let planning = PlanningService(context: context)
        dailyPlan = planning.dailyPlan(for: Date())
        weeklyPlan = planning.weeklyPlan(for: Date())
        review = planning.weeklyReview(for: Date())
    }

    private var dailySubtitle: String {
        guard let dailyPlan, dailyPlan.isComplete else { return "Pick the three things that would make today count" }
        if dailyPlan.isIntentionalRestDay { return "Set aside for rest" }
        return "\(dailyPlan.bigThree.count) chosen · \(Format.percent(dailyPlan.progress)) done"
    }

    private var weeklySubtitle: String {
        guard let weeklyPlan, weeklyPlan.isComplete else { return "Set the outcomes that matter this week" }
        return "\(weeklyPlan.entries(of: .outcome).count) outcomes · \(Format.percent(weeklyPlan.progress)) done"
    }

    private var reviewSubtitle: String {
        guard let review, review.isComplete else { return "See where your energy went" }
        if let ratio = review.snapshot.signalRatio {
            return "Signal ratio \(Format.percent(ratio))"
        }
        return "Done"
    }
}

struct PlanCard: View {
    let symbolName: String
    let title: String
    let subtitle: String
    var token: PaletteToken = .blue
    var isDone: Bool

    var body: some View {
        Card {
            HStack(spacing: Theme.Spacing.m) {
                Image(systemName: symbolName)
                    .font(.title3)
                    .foregroundStyle(token.color)
                    .frame(width: 40, height: 40)
                    .background(token.soft, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(Theme.Typography.cardTitle)
                        .foregroundStyle(Theme.Colors.textPrimary)
                    Text(subtitle)
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                Image(systemName: isDone ? "checkmark.circle.fill" : "chevron.right")
                    .font(isDone ? .body : .caption)
                    .foregroundStyle(isDone ? Theme.Colors.positive : Theme.Colors.textTertiary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
