import SwiftUI
import SwiftData
import SpokenKit

/// Purchases and costs across everything.
///
/// The headline answers the question people actually have: what does all of
/// this cost if I buy everything currently on my lists?
struct PurchasesView: View {
    @Environment(\.modelContext) private var context
    @Query private var items: [PurchaseItem]
    @Query private var projects: [Project]
    @Query private var recurring: [RecurringCostItem]

    @State private var summary = FinancialSummary()
    @State private var byProject: [(project: Project?, summary: FinancialSummary)] = []
    @State private var upcomingThisMonth: Decimal = 0
    @State private var isShowingEditor = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                if items.isEmpty && recurring.isEmpty {
                    EmptyStateView(
                        symbolName: "cart",
                        title: "Nothing planned yet",
                        message: "Add equipment, software or other costs you're weighing up. Keeping them here makes the real price of a project visible before you commit.",
                        actionTitle: "Add something",
                        action: { isShowingEditor = true },
                        showsMascot: true
                    )
                } else {
                    totalCard
                    if upcomingThisMonth > 0 { upcomingCard }
                    projectBreakdown
                    generalListSection
                }
            }
            .padding(Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xxxl)
        }
        .background(Theme.Colors.background)
        .navigationTitle("Purchases")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { isShowingEditor = true } label: { Image(systemName: "plus") }
                    .accessibilityLabel("Add a purchase")
            }
        }
        .sheet(isPresented: $isShowingEditor) { PurchaseEditorView(item: nil, project: nil) }
        .task { refresh() }
    }

    private func refresh() {
        let service = PurchaseService(context: context)
        summary = service.overallSummary()
        byProject = service.summariesByProject().filter { $0.summary.totalPotential > 0 || $0.summary.monthlyRecurring > 0 }
        upcomingThisMonth = service.upcomingSpend(in: DayMath().month(containing: Date()))
    }

    private var totalCard: some View {
        Card {
            VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                Text("If you bought everything planned")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textSecondary)
                Text(Format.moneyRounded(summary.totalPotential))
                    .font(.system(size: 40, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(Theme.Colors.textPrimary)

                HStack(spacing: Theme.Spacing.m) {
                    StatTile(value: Format.moneyRounded(summary.committed), label: "committed", token: .sage)
                    StatTile(value: Format.moneyRounded(summary.planned), label: "planned", token: .blue)
                    StatTile(value: Format.moneyRounded(summary.considering), label: "considering", token: .slate)
                }

                if summary.monthlyRecurring > 0 {
                    Divider().overlay(Theme.Colors.separator)
                    HStack {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(Format.money(summary.monthlyRecurring) + " a month")
                                .font(Theme.Typography.metricSmall)
                                .foregroundStyle(Theme.Colors.textPrimary)
                            Text("in subscriptions · \(Format.moneyRounded(summary.annualRecurring)) a year")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                        }
                        Spacer(minLength: 0)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private var upcomingCard: some View {
        Card {
            HStack(spacing: Theme.Spacing.m) {
                Image(systemName: "calendar.badge.clock")
                    .foregroundStyle(PaletteToken.clay.color)
                VStack(alignment: .leading, spacing: 1) {
                    Text(Format.moneyRounded(upcomingThisMonth))
                        .font(Theme.Typography.metricSmall)
                        .foregroundStyle(Theme.Colors.textPrimary)
                    Text("expected this month")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .combine)
        }
    }

    private var projectBreakdown: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "By project")
            ForEach(byProject.indices, id: \.self) { index in
                let entry = byProject[index]
                Group {
                    if let project = entry.project {
                        NavigationLink { ProjectPurchasesView(project: project) } label: {
                            costRow(
                                name: project.name,
                                symbolName: project.symbolName,
                                token: project.colorToken,
                                summary: entry.summary
                            )
                        }
                        .buttonStyle(.plain)
                    } else {
                        costRow(name: "General", symbolName: "cart", token: .peach, summary: entry.summary)
                    }
                }
            }
        }
    }

    private func costRow(name: String, symbolName: String, token: PaletteToken, summary: FinancialSummary) -> some View {
        Card(padding: Theme.Spacing.m) {
            HStack(spacing: Theme.Spacing.m) {
                Image(systemName: symbolName)
                    .foregroundStyle(token.color)
                    .frame(width: 28)
                VStack(alignment: .leading, spacing: 1) {
                    Text(name)
                        .font(Theme.Typography.callout)
                        .foregroundStyle(Theme.Colors.textPrimary)
                    Text("\(summary.itemCount) items")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textTertiary)
                }
                Spacer(minLength: 0)
                Text(Format.moneyRounded(summary.totalPotential))
                    .font(Theme.Typography.metricSmall)
                    .foregroundStyle(Theme.Colors.textPrimary)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var generalListSection: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            SectionHeader(title: "Not tied to a project")
            let general = items.filter { $0.project == nil }
            if general.isEmpty {
                Card {
                    Text("Anything you're weighing up that isn't part of a project lands here.")
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
            } else {
                Card(padding: Theme.Spacing.m) {
                    VStack(spacing: 0) {
                        ForEach(general.sorted { $0.createdAt > $1.createdAt }) { item in
                            NavigationLink { PurchaseDetailView(item: item) } label: {
                                PurchaseRow(item: item)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
        }
    }
}

/// One project's cart.
struct ProjectPurchasesView: View {
    let project: Project

    @Environment(\.modelContext) private var context
    @State private var summary = FinancialSummary()
    @State private var isShowingEditor = false

    private var items: [PurchaseItem] {
        project.purchases.sorted { $0.status.rawValue < $1.status.rawValue }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                Card {
                    VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                        Text("Total planned cost")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                        Text(Format.moneyRounded(summary.totalPotential))
                            .font(Theme.Typography.metric)
                            .foregroundStyle(Theme.Colors.textPrimary)
                        if summary.annualRecurring > 0 {
                            Text("First year including subscriptions: \(Format.moneyRounded(summary.firstYearTotal))")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                        }
                    }
                }

                if items.isEmpty {
                    EmptyStateView(
                        symbolName: "cart",
                        title: "Nothing planned yet",
                        message: "Add equipment, software or other costs you're considering.",
                        actionTitle: "Add an item",
                        action: { isShowingEditor = true }
                    )
                } else {
                    Card(padding: Theme.Spacing.m) {
                        VStack(spacing: 0) {
                            ForEach(items) { item in
                                NavigationLink { PurchaseDetailView(item: item) } label: {
                                    PurchaseRow(item: item)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }

                if !project.recurringCosts.isEmpty {
                    VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                        SectionHeader(title: "Recurring")
                        Card(padding: Theme.Spacing.m) {
                            VStack(spacing: Theme.Spacing.s) {
                                ForEach(project.recurringCosts) { cost in
                                    HStack {
                                        Text(cost.name)
                                            .font(Theme.Typography.callout)
                                        Spacer(minLength: Theme.Spacing.s)
                                        Text("\(Format.money(cost.amount)) \(cost.cadence.title.lowercased())")
                                            .font(Theme.Typography.caption)
                                            .foregroundStyle(Theme.Colors.textSecondary)
                                    }
                                    .accessibilityElement(children: .combine)
                                }
                            }
                        }
                    }
                }
            }
            .padding(Theme.Spacing.l)
            .padding(.bottom, Theme.Spacing.xxxl)
        }
        .background(Theme.Colors.background)
        .navigationTitle(project.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { isShowingEditor = true } label: { Image(systemName: "plus") }
                    .accessibilityLabel("Add a purchase")
            }
        }
        .sheet(isPresented: $isShowingEditor) { PurchaseEditorView(item: nil, project: project) }
        .task { summary = PurchaseService(context: context).summary(for: project) }
    }
}

struct PurchaseRow: View {
    let item: PurchaseItem

    var body: some View {
        HStack(spacing: Theme.Spacing.m) {
            Image(systemName: item.status.symbolName)
                .foregroundStyle(item.status.color.color)
                .frame(width: 24)
            VStack(alignment: .leading, spacing: 1) {
                Text(item.name)
                    .font(Theme.Typography.callout)
                    .foregroundStyle(Theme.Colors.textPrimary)
                    .lineLimit(1)
                HStack(spacing: Theme.Spacing.xs) {
                    Text(item.status.title)
                    if !item.displayVendor.isEmpty {
                        Text("·")
                        Text(item.displayVendor)
                    }
                    if item.necessity == .needed {
                        Text("· needed")
                    }
                }
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textTertiary)
            }
            Spacer(minLength: Theme.Spacing.s)
            Text(Format.money(item.total, code: item.currencyCode))
                .font(Theme.Typography.callout)
                .monospacedDigit()
                .foregroundStyle(Theme.Colors.textPrimary)
        }
        .frame(minHeight: 48)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
