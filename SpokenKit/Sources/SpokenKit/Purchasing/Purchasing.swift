import Foundation

/// Where a purchase sits between "I wonder" and "it arrived".
public enum PurchaseStatus: Int, Codable, CaseIterable, Sendable, Comparable {
    case idea = 0
    case researching = 1
    case saved = 2
    case planned = 3
    case readyToBuy = 4
    case ordered = 5
    case purchased = 6
    case canceled = 7

    public static func < (lhs: PurchaseStatus, rhs: PurchaseStatus) -> Bool {
        lhs.rawValue < rhs.rawValue
    }

    public var title: String {
        switch self {
        case .idea: return "Idea"
        case .researching: return "Researching"
        case .saved: return "Saved"
        case .planned: return "Planned"
        case .readyToBuy: return "Ready to buy"
        case .ordered: return "Ordered"
        case .purchased: return "Purchased"
        case .canceled: return "Canceled"
        }
    }

    /// Money that has actually left, or is certain to.
    public var isCommitted: Bool { self == .ordered || self == .purchased }
    /// Firmly intended, not yet bought.
    public var isPlanned: Bool { self == .planned || self == .readyToBuy }
    /// Still just a possibility.
    public var isConsidering: Bool { self == .idea || self == .researching || self == .saved }
    public var countsTowardCost: Bool { self != .canceled }
}

/// Whether an item is genuinely required or simply wanted. Surfacing this makes
/// trimming a list far easier than a wall of undifferentiated prices.
public enum PurchaseNecessity: Int, Codable, CaseIterable, Sendable {
    case wanted = 0
    case nice = 1
    case needed = 2

    public var title: String {
        switch self {
        case .wanted: return "Wanted"
        case .nice: return "Nice to have"
        case .needed: return "Needed"
        }
    }
}

/// One line on a purchase list.
///
/// Money is `Decimal` throughout. Binary floating point is the wrong type for
/// currency and the errors it produces are exactly the sort a user notices.
public struct PurchaseLine: Sendable, Equatable, Identifiable {
    public var id: UUID
    public var unitPrice: Decimal
    public var quantity: Int
    public var estimatedTax: Decimal
    public var estimatedShipping: Decimal
    public var status: PurchaseStatus
    public var necessity: PurchaseNecessity
    public var projectID: UUID?

    public init(
        id: UUID = UUID(),
        unitPrice: Decimal,
        quantity: Int = 1,
        estimatedTax: Decimal = 0,
        estimatedShipping: Decimal = 0,
        status: PurchaseStatus = .idea,
        necessity: PurchaseNecessity = .wanted,
        projectID: UUID? = nil
    ) {
        self.id = id
        self.unitPrice = unitPrice
        self.quantity = quantity
        self.estimatedTax = estimatedTax
        self.estimatedShipping = estimatedShipping
        self.status = status
        self.necessity = necessity
        self.projectID = projectID
    }

    public var subtotal: Decimal { unitPrice * Decimal(max(0, quantity)) }

    public var total: Decimal { subtotal + estimatedTax + estimatedShipping }
}

/// How often a cost recurs.
public enum CostCadence: Int, Codable, CaseIterable, Sendable {
    case oneTime = 0
    case weekly = 1
    case monthly = 2
    case quarterly = 3
    case annual = 4

    public var title: String {
        switch self {
        case .oneTime: return "One time"
        case .weekly: return "Weekly"
        case .monthly: return "Monthly"
        case .quarterly: return "Quarterly"
        case .annual: return "Annual"
        }
    }

    /// Times per year this cost lands. Weekly uses 52.
    public var occurrencesPerYear: Decimal {
        switch self {
        case .oneTime: return 0
        case .weekly: return 52
        case .monthly: return 12
        case .quarterly: return 4
        case .annual: return 1
        }
    }
}

public struct RecurringCost: Sendable, Equatable, Identifiable {
    public var id: UUID
    public var amount: Decimal
    public var cadence: CostCadence
    public var isActive: Bool
    public var projectID: UUID?

    public init(
        id: UUID = UUID(),
        amount: Decimal,
        cadence: CostCadence,
        isActive: Bool = true,
        projectID: UUID? = nil
    ) {
        self.id = id
        self.amount = amount
        self.cadence = cadence
        self.isActive = isActive
        self.projectID = projectID
    }

    public var annualEquivalent: Decimal { amount * cadence.occurrencesPerYear }

    /// Monthly equivalent, rounded to cents so the figure the user sees adds up.
    public var monthlyEquivalent: Decimal {
        Money.round(annualEquivalent / 12)
    }
}

public enum Money {
    /// Bankers-free, plain half-up rounding to two places — what a person
    /// expects when they read a price.
    public static func round(_ value: Decimal, places: Int = 2) -> Decimal {
        var input = value
        var result = Decimal()
        NSDecimalRound(&result, &input, places, .plain)
        return result
    }
}
