import Foundation

/// The money picture for one project, or for everything at once.
public struct FinancialSummary: Sendable, Equatable {
    /// Bought or ordered — money gone or as good as gone.
    public var committed: Decimal
    /// Firmly planned, not yet bought.
    public var planned: Decimal
    /// Still under consideration.
    public var considering: Decimal
    public var monthlyRecurring: Decimal
    public var annualRecurring: Decimal
    public var itemCount: Int

    public init(
        committed: Decimal = 0,
        planned: Decimal = 0,
        considering: Decimal = 0,
        monthlyRecurring: Decimal = 0,
        annualRecurring: Decimal = 0,
        itemCount: Int = 0
    ) {
        self.committed = committed
        self.planned = planned
        self.considering = considering
        self.monthlyRecurring = monthlyRecurring
        self.annualRecurring = annualRecurring
        self.itemCount = itemCount
    }

    /// What is still to be spent on things already decided on.
    public var remaining: Decimal { planned }

    /// Everything decided on, bought or not.
    public var totalCommittedAndPlanned: Decimal { committed + planned }

    /// The number the brief asks for: what this costs if the user buys
    /// everything currently on the list.
    public var totalPotential: Decimal { committed + planned + considering }

    /// First-year cost including subscriptions, which is usually the honest
    /// figure for "what will this actually cost me".
    public var firstYearTotal: Decimal { totalPotential + annualRecurring }
}

public struct FinancialsCalculator: Sendable {
    public init() {}

    public func summary(lines: [PurchaseLine], recurring: [RecurringCost]) -> FinancialSummary {
        var summary = FinancialSummary()

        for line in lines where line.status.countsTowardCost {
            let total = line.total
            if line.status.isCommitted {
                summary.committed += total
            } else if line.status.isPlanned {
                summary.planned += total
            } else {
                summary.considering += total
            }
            summary.itemCount += 1
        }

        for cost in recurring where cost.isActive && cost.cadence != .oneTime {
            summary.monthlyRecurring += cost.monthlyEquivalent
            summary.annualRecurring += cost.annualEquivalent
        }

        summary.committed = Money.round(summary.committed)
        summary.planned = Money.round(summary.planned)
        summary.considering = Money.round(summary.considering)
        summary.monthlyRecurring = Money.round(summary.monthlyRecurring)
        summary.annualRecurring = Money.round(summary.annualRecurring)
        return summary
    }

    /// Per-project breakdown, for the aggregate Costs screen.
    public func summaries(
        lines: [PurchaseLine],
        recurring: [RecurringCost]
    ) -> [UUID?: FinancialSummary] {
        var grouped: [UUID?: (lines: [PurchaseLine], costs: [RecurringCost])] = [:]
        for line in lines {
            grouped[line.projectID, default: ([], [])].lines.append(line)
        }
        for cost in recurring {
            grouped[cost.projectID, default: ([], [])].costs.append(cost)
        }
        return grouped.mapValues { summary(lines: $0.lines, recurring: $0.costs) }
    }

    /// Spend expected to land inside a date range, based on target purchase
    /// dates. Used by the "upcoming this month" figure.
    public func upcomingSpend(
        lines: [PurchaseLine],
        targetDates: [UUID: Date],
        in range: Range<Date>
    ) -> Decimal {
        let total = lines
            .filter { $0.status.countsTowardCost && !$0.status.isCommitted }
            .filter { line in
                guard let date = targetDates[line.id] else { return false }
                return range.contains(date)
            }
            .reduce(Decimal(0)) { $0 + $1.total }
        return Money.round(total)
    }
}
