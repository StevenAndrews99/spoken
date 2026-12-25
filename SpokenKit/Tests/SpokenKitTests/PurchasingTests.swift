import Foundation
import Testing
@testable import SpokenKit

@Suite("Purchasing and project cost")
struct PurchasingTests {
    let calculator = FinancialsCalculator()
    let musicProduction = UUID()

    /// The example from the brief, priced end to end.
    private var musicProductionCart: [PurchaseLine] {
        [
            PurchaseLine(unitPrice: Decimal(string: "199.00")!, status: .planned, necessity: .needed, projectID: musicProduction),
            PurchaseLine(unitPrice: Decimal(string: "499.00")!, status: .planned, necessity: .needed, projectID: musicProduction),
            PurchaseLine(unitPrice: Decimal(string: "249.00")!, status: .saved, necessity: .nice, projectID: musicProduction),
            PurchaseLine(unitPrice: Decimal(string: "299.00")!, status: .idea, necessity: .wanted, projectID: musicProduction)
        ]
    }

    @Test("Planned cart totals are exact")
    func cartTotals() {
        let summary = calculator.summary(lines: musicProductionCart, recurring: [])
        #expect(summary.planned == Decimal(string: "698.00"))
        #expect(summary.considering == Decimal(string: "548.00"))
        #expect(summary.totalPotential == Decimal(string: "1246.00"))
        #expect(summary.itemCount == 4)
    }

    /// Currency arithmetic that binary floating point gets wrong.
    @Test("Money arithmetic is exact")
    func moneyIsExact() {
        let lines = (0..<10).map { _ in
            PurchaseLine(unitPrice: Decimal(string: "0.10")!, status: .planned)
        }
        #expect(calculator.summary(lines: lines, recurring: []).planned == Decimal(string: "1.00"))
    }

    @Test("Quantity, tax and shipping all land in the total")
    func lineTotals() {
        let line = PurchaseLine(
            unitPrice: Decimal(string: "24.99")!,
            quantity: 3,
            estimatedTax: Decimal(string: "6.19")!,
            estimatedShipping: Decimal(string: "9.99")!,
            status: .planned
        )
        #expect(line.subtotal == Decimal(string: "74.97"))
        #expect(line.total == Decimal(string: "91.15"))
    }

    @Test("Canceled items cost nothing")
    func canceledIsExcluded() {
        var lines = musicProductionCart
        lines[0].status = .canceled
        let summary = calculator.summary(lines: lines, recurring: [])
        #expect(summary.planned == Decimal(string: "499.00"))
        #expect(summary.itemCount == 3)
    }

    @Test("Ordered and purchased both read as committed")
    func committedSpend() {
        var lines = musicProductionCart
        lines[0].status = .ordered
        lines[1].status = .purchased
        let summary = calculator.summary(lines: lines, recurring: [])
        #expect(summary.committed == Decimal(string: "698.00"))
        #expect(summary.planned == 0)
        #expect(summary.remaining == 0)
    }

    @Test("Subscriptions are normalised to monthly and annual")
    func recurringCosts() {
        let costs = [
            RecurringCost(amount: Decimal(string: "12.99")!, cadence: .monthly),
            RecurringCost(amount: Decimal(string: "99.00")!, cadence: .annual),
            RecurringCost(amount: Decimal(string: "30.00")!, cadence: .quarterly)
        ]
        let summary = calculator.summary(lines: [], recurring: costs)
        #expect(summary.annualRecurring == Decimal(string: "374.88"))
        #expect(summary.monthlyRecurring == Decimal(string: "31.24"))
    }

    @Test("Inactive subscriptions are not billed")
    func inactiveRecurringIgnored() {
        let costs = [RecurringCost(amount: 50, cadence: .monthly, isActive: false)]
        #expect(calculator.summary(lines: [], recurring: costs).monthlyRecurring == 0)
    }

    @Test("First-year total includes subscriptions")
    func firstYearTotal() {
        let summary = calculator.summary(
            lines: musicProductionCart,
            recurring: [RecurringCost(amount: Decimal(string: "10.00")!, cadence: .monthly)]
        )
        #expect(summary.firstYearTotal == Decimal(string: "1366.00"))
    }

    @Test("Costs split by project, with the general list kept separate")
    func perProjectBreakdown() {
        var lines = musicProductionCart
        lines.append(PurchaseLine(unitPrice: Decimal(string: "40.00")!, status: .planned, projectID: nil))

        let summaries = calculator.summaries(lines: lines, recurring: [])
        #expect(summaries[musicProduction]?.totalPotential == Decimal(string: "1246.00"))
        #expect(summaries[UUID?.none]?.planned == Decimal(string: "40.00"))
    }

    @Test("Upcoming spend counts only unbought items inside the window")
    func upcomingSpend() {
        let now = Date(timeIntervalSince1970: 1_770_000_000)
        var lines = musicProductionCart
        lines[1].status = .purchased

        let targets: [UUID: Date] = [
            lines[0].id: now.addingTimeInterval(5 * 86_400),
            lines[1].id: now.addingTimeInterval(5 * 86_400),
            lines[2].id: now.addingTimeInterval(90 * 86_400)
        ]
        let spend = calculator.upcomingSpend(
            lines: lines,
            targetDates: targets,
            in: now..<now.addingTimeInterval(30 * 86_400)
        )
        #expect(spend == Decimal(string: "199.00"))
    }

    @Test("An empty list costs nothing")
    func emptyIsZero() {
        let summary = calculator.summary(lines: [], recurring: [])
        #expect(summary.totalPotential == 0)
        #expect(summary.firstYearTotal == 0)
    }
}
