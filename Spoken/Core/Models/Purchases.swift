import Foundation
import SwiftData
import SpokenKit

/// A named collection of things to buy. Every project can have one, and there
/// is always a general list that belongs to no project.
@Model
final class PurchaseList {
    var id: UUID = UUID()
    var name: String = ""
    var detail: String = ""
    var symbolName: String = "cart"
    var colorTokenRaw: String = PaletteToken.peach.rawValue
    var createdAt: Date = Date()
    /// The single list that is not tied to a project.
    var isGeneral: Bool = false

    @Relationship(deleteRule: .nullify, inverse: \PurchaseItem.list)
    var items: [PurchaseItem] = []

    init(name: String, symbolName: String = "cart", colorToken: PaletteToken = .peach, isGeneral: Bool = false) {
        self.name = name
        self.symbolName = symbolName
        self.colorTokenRaw = colorToken.rawValue
        self.isGeneral = isGeneral
    }

    var colorToken: PaletteToken {
        get { PaletteToken(rawValue: colorTokenRaw) ?? .peach }
        set { colorTokenRaw = newValue.rawValue }
    }
}

/// Something the user is thinking about buying, or already has.
@Model
final class PurchaseItem {
    var id: UUID = UUID()
    var name: String = ""
    var detail: String = ""
    var vendor: String = ""
    var urlString: String = ""

    /// Currency is `Decimal` throughout. Binary floating point produces
    /// rounding errors on money that users notice and do not forgive.
    var unitPrice: Decimal = Decimal(0)
    var quantity: Int = 1
    var estimatedTax: Decimal = Decimal(0)
    var estimatedShipping: Decimal = Decimal(0)
    var currencyCode: String = "USD"

    var statusRaw: Int = PurchaseStatus.idea.rawValue
    var necessityRaw: Int = PurchaseNecessity.wanted.rawValue
    var priorityRaw: Int = Priority.normal.rawValue
    var category: String = ""

    var targetPurchaseDate: Date?
    var purchasedAt: Date?
    var createdAt: Date = Date()
    var notes: String = ""
    var sortOrder: Int = 0

    /// Cached link preview metadata, fetched with `LPMetadataProvider` rather
    /// than by scraping. Nil until a preview succeeds, and never required.
    var previewTitle: String?
    var previewImageData: Data?

    var project: Project?
    var goal: Goal?
    var list: PurchaseList?

    init(
        name: String,
        unitPrice: Decimal = 0,
        quantity: Int = 1,
        status: PurchaseStatus = .idea,
        necessity: PurchaseNecessity = .wanted,
        vendor: String = "",
        urlString: String = ""
    ) {
        self.name = name
        self.unitPrice = unitPrice
        self.quantity = quantity
        self.statusRaw = status.rawValue
        self.necessityRaw = necessity.rawValue
        self.vendor = vendor
        self.urlString = urlString
    }

    var status: PurchaseStatus {
        get { PurchaseStatus(rawValue: statusRaw) ?? .idea }
        set { statusRaw = newValue.rawValue }
    }

    var necessity: PurchaseNecessity {
        get { PurchaseNecessity(rawValue: necessityRaw) ?? .wanted }
        set { necessityRaw = newValue.rawValue }
    }

    var priority: Priority {
        get { Priority(rawValue: priorityRaw) ?? .normal }
        set { priorityRaw = newValue.rawValue }
    }

    var url: URL? { URL(string: urlString) }

    /// Vendor if the user named one, otherwise the link's host.
    var displayVendor: String {
        if !vendor.isEmpty { return vendor }
        guard let host = url?.host() else { return "" }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }

    var subtotal: Decimal { unitPrice * Decimal(max(0, quantity)) }

    var total: Decimal { subtotal + estimatedTax + estimatedShipping }

    /// The value type the pricing engine works with.
    var line: PurchaseLine {
        PurchaseLine(
            id: id,
            unitPrice: unitPrice,
            quantity: quantity,
            estimatedTax: estimatedTax,
            estimatedShipping: estimatedShipping,
            status: status,
            necessity: necessity,
            projectID: project?.id
        )
    }
}

/// A cost that keeps coming back: a subscription, a licence, a service fee.
@Model
final class RecurringCostItem {
    var id: UUID = UUID()
    var name: String = ""
    var detail: String = ""
    var amount: Decimal = Decimal(0)
    var cadenceRaw: Int = CostCadence.monthly.rawValue
    var currencyCode: String = "USD"
    var isActive: Bool = true
    var startDate: Date?
    var endDate: Date?
    var createdAt: Date = Date()

    var project: Project?

    init(name: String, amount: Decimal, cadence: CostCadence = .monthly) {
        self.name = name
        self.amount = amount
        self.cadenceRaw = cadence.rawValue
    }

    var cadence: CostCadence {
        get { CostCadence(rawValue: cadenceRaw) ?? .monthly }
        set { cadenceRaw = newValue.rawValue }
    }

    var cost: RecurringCost {
        RecurringCost(id: id, amount: amount, cadence: cadence, isActive: isActive, projectID: project?.id)
    }
}
