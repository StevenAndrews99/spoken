import Foundation
import SwiftData
import SpokenKit

/// Purchase lists and what they add up to.
@MainActor
struct PurchaseService {
    let context: ModelContext
    var calculator = FinancialsCalculator()

    init(context: ModelContext) {
        self.context = context
    }

    // MARK: - Lists

    /// The one list that belongs to no project. Created on demand so a fresh
    /// install always has somewhere to put a stray idea.
    func generalList() -> PurchaseList {
        let descriptor = FetchDescriptor<PurchaseList>(predicate: #Predicate { $0.isGeneral })
        if let existing = try? context.fetch(descriptor).first { return existing }

        let list = PurchaseList(name: "General", symbolName: "cart", colorToken: .peach, isGeneral: true)
        context.insert(list)
        return list
    }

    // MARK: - Totals

    func summary(for project: Project) -> FinancialSummary {
        calculator.summary(
            lines: project.purchases.map(\.line),
            recurring: project.recurringCosts.map(\.cost)
        )
    }

    func summary(for list: PurchaseList) -> FinancialSummary {
        calculator.summary(lines: list.items.map(\.line), recurring: [])
    }

    /// Every planned and potential cost, across every project and the general
    /// list. The aggregate Costs screen.
    func overallSummary() -> FinancialSummary {
        calculator.summary(
            lines: allItems().map(\.line),
            recurring: allRecurring().map(\.cost)
        )
    }

    func summariesByProject() -> [(project: Project?, summary: FinancialSummary)] {
        let projects = (try? context.fetch(FetchDescriptor<Project>())) ?? []
        let byID = Dictionary(uniqueKeysWithValues: projects.map { ($0.id, $0) })

        let grouped = calculator.summaries(
            lines: allItems().map(\.line),
            recurring: allRecurring().map(\.cost)
        )

        return grouped
            .map { (project: $0.key.flatMap { byID[$0] }, summary: $0.value) }
            .sorted { $0.summary.totalPotential > $1.summary.totalPotential }
    }

    /// Spend expected inside a range, from target purchase dates.
    func upcomingSpend(in range: Range<Date>) -> Decimal {
        let items = allItems()
        var dates: [UUID: Date] = [:]
        for item in items {
            if let date = item.targetPurchaseDate { dates[item.id] = date }
        }
        return calculator.upcomingSpend(lines: items.map(\.line), targetDates: dates, in: range)
    }

    // MARK: - Actions

    func markPurchased(_ item: PurchaseItem, at date: Date = Date()) {
        item.status = .purchased
        item.purchasedAt = date
        ActivityLog(context: context).record(
            .purchaseMade,
            title: item.name,
            at: date,
            project: item.project
        )
    }

    private func allItems() -> [PurchaseItem] {
        (try? context.fetch(FetchDescriptor<PurchaseItem>())) ?? []
    }

    private func allRecurring() -> [RecurringCostItem] {
        (try? context.fetch(FetchDescriptor<RecurringCostItem>())) ?? []
    }
}
