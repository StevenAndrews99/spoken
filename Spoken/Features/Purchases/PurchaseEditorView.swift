import SwiftUI
import SwiftData
import LinkPresentation
import SpokenKit

/// One purchase, in detail.
struct PurchaseDetailView: View {
    @Bindable var item: PurchaseItem

    @Environment(\.modelContext) private var context
    @State private var isShowingEditor = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Theme.Spacing.xl) {
                Card {
                    VStack(alignment: .leading, spacing: Theme.Spacing.m) {
                        Text(item.name)
                            .font(Theme.Typography.title)
                            .foregroundStyle(Theme.Colors.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)

                        Text(Format.money(item.total, code: item.currencyCode))
                            .font(Theme.Typography.metric)
                            .foregroundStyle(Theme.Colors.textPrimary)

                        if item.quantity > 1 || item.estimatedTax > 0 || item.estimatedShipping > 0 {
                            VStack(alignment: .leading, spacing: 2) {
                                priceLine("\(item.quantity) × \(Format.money(item.unitPrice))", item.subtotal)
                                if item.estimatedTax > 0 { priceLine("Tax", item.estimatedTax) }
                                if item.estimatedShipping > 0 { priceLine("Shipping", item.estimatedShipping) }
                            }
                        }

                        HStack(spacing: Theme.Spacing.s) {
                            Chip(title: item.status.title, symbolName: item.status.symbolName, token: item.status.color)
                            Chip(title: item.necessity.title, token: item.necessity == .needed ? .sage : .slate)
                        }

                        if let url = item.url {
                            Link(destination: url) {
                                LinkRow(
                                    symbolName: "link",
                                    title: item.displayVendor.isEmpty ? "Open link" : item.displayVendor,
                                    subtitle: url.absoluteString,
                                    token: .blue
                                )
                            }
                        }
                    }
                }

                if let project = item.project {
                    NavigationLink { ProjectDashboardView(project: project) } label: {
                        Card { LinkRow(symbolName: project.symbolName, title: project.name, subtitle: "Project", token: project.colorToken) }
                    }
                    .buttonStyle(.plain)
                }

                if !item.notes.isEmpty {
                    Card {
                        Text(item.notes)
                            .font(Theme.Typography.body)
                            .foregroundStyle(Theme.Colors.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }

                if item.status != .purchased {
                    Button("Mark as bought") {
                        PurchaseService(context: context).markPurchased(item)
                        Haptics.light()
                    }
                    .buttonStyle(SoftButtonStyle(token: .sage, isProminent: true))
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(Theme.Spacing.l)
        }
        .background(Theme.Colors.background)
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Edit") { isShowingEditor = true }
            }
        }
        .sheet(isPresented: $isShowingEditor) {
            PurchaseEditorView(item: item, project: item.project)
        }
    }

    private func priceLine(_ label: String, _ amount: Decimal) -> some View {
        HStack {
            Text(label)
            Spacer()
            Text(Format.money(amount, code: item.currencyCode))
        }
        .font(Theme.Typography.caption)
        .foregroundStyle(Theme.Colors.textSecondary)
    }
}

struct PurchaseEditorView: View {
    let item: PurchaseItem?
    let project: Project?

    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \Project.name) private var projects: [Project]

    @State private var name = ""
    @State private var detail = ""
    @State private var vendor = ""
    @State private var urlString = ""
    @State private var priceText = ""
    @State private var quantity = 1
    @State private var taxText = ""
    @State private var shippingText = ""
    @State private var status: PurchaseStatus = .idea
    @State private var necessity: PurchaseNecessity = .wanted
    @State private var selectedProject: Project?
    @State private var targetDate: Date?
    @State private var isFetchingPreview = false
    @State private var previewTitle: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("What is it?", text: $name)
                    TextField("Notes", text: $detail, axis: .vertical)
                        .lineLimit(1...4)
                }

                Section("Price") {
                    // Money is entered as text and parsed as Decimal. Binding a
                    // Double here would round prices in ways users notice.
                    LabeledContent("Price") {
                        TextField("0.00", text: $priceText)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    Stepper("Quantity: \(quantity)", value: $quantity, in: 1...99)
                    LabeledContent("Estimated tax") {
                        TextField("0.00", text: $taxText)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    LabeledContent("Shipping") {
                        TextField("0.00", text: $shippingText)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    LabeledContent("Total") {
                        Text(Format.money(computedTotal))
                            .foregroundStyle(Theme.Colors.textSecondary)
                    }
                }

                Section("Where from") {
                    TextField("Vendor", text: $vendor)
                    TextField("Link", text: $urlString)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    if !urlString.isEmpty {
                        Button(isFetchingPreview ? "Fetching…" : "Fetch title") {
                            fetchPreview()
                        }
                        .disabled(isFetchingPreview)
                    }
                    if let previewTitle {
                        Text(previewTitle)
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textSecondary)
                    }
                }

                Section("Status") {
                    Picker("Status", selection: $status) {
                        ForEach(PurchaseStatus.allCases, id: \.self) { Text($0.title).tag($0) }
                    }
                    Picker("Need or want", selection: $necessity) {
                        ForEach(PurchaseNecessity.allCases, id: \.self) { Text($0.title).tag($0) }
                    }
                    Picker("Project", selection: $selectedProject) {
                        Text("None").tag(Project?.none)
                        ForEach(projects) { Text($0.name).tag(Project?.some($0)) }
                    }
                    OptionalDatePicker(title: "Target purchase date", date: $targetDate)
                }

                if let item {
                    Section {
                        Button("Delete", role: .destructive) {
                            context.delete(item)
                            dismiss()
                        }
                    }
                }
            }
            .navigationTitle(item == nil ? "New purchase" : "Edit purchase")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .fontWeight(.semibold)
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear(perform: load)
        }
    }

    private var computedTotal: Decimal {
        decimal(priceText) * Decimal(quantity) + decimal(taxText) + decimal(shippingText)
    }

    /// Parses a typed amount without going through `Double`.
    private func decimal(_ text: String) -> Decimal {
        let cleaned = text.replacingOccurrences(of: ",", with: ".")
        return Decimal(string: cleaned, locale: Locale(identifier: "en_US_POSIX")) ?? 0
    }

    private func load() {
        selectedProject = item?.project ?? project
        guard let item else { return }
        name = item.name
        detail = item.detail
        vendor = item.vendor
        urlString = item.urlString
        priceText = "\(item.unitPrice)"
        quantity = item.quantity
        taxText = item.estimatedTax == 0 ? "" : "\(item.estimatedTax)"
        shippingText = item.estimatedShipping == 0 ? "" : "\(item.estimatedShipping)"
        status = item.status
        necessity = item.necessity
        targetDate = item.targetPurchaseDate
        previewTitle = item.previewTitle
    }

    /// Uses Apple's own link metadata rather than scraping.
    ///
    /// Scraping retailer pages is fragile, gets blocked, and would make the app
    /// depend on the network to do something as basic as saving a link. This
    /// asks the system for a title and gracefully does nothing if it fails.
    private func fetchPreview() {
        guard let url = URL(string: urlString), url.scheme?.hasPrefix("http") == true else { return }
        isFetchingPreview = true

        _Concurrency.Task {
            defer { isFetchingPreview = false }
            let provider = LPMetadataProvider()
            guard let metadata = try? await provider.startFetchingMetadata(for: url) else { return }
            await MainActor.run {
                previewTitle = metadata.title
                if name.trimmingCharacters(in: .whitespaces).isEmpty, let title = metadata.title {
                    name = title
                }
                if vendor.isEmpty, let host = url.host() {
                    vendor = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
                }
            }
        }
    }

    private func save() {
        let target = item ?? {
            let created = PurchaseItem(name: name)
            created.list = PurchaseService(context: context).generalList()
            context.insert(created)
            return created
        }()

        target.name = name
        target.detail = detail
        target.vendor = vendor
        target.urlString = urlString
        target.unitPrice = decimal(priceText)
        target.quantity = quantity
        target.estimatedTax = decimal(taxText)
        target.estimatedShipping = decimal(shippingText)
        target.status = status
        target.necessity = necessity
        target.project = selectedProject
        target.targetPurchaseDate = targetDate
        target.previewTitle = previewTitle

        if status == .purchased && target.purchasedAt == nil {
            PurchaseService(context: context).markPurchased(target)
        }

        try? context.save()
        Haptics.light()
        dismiss()
    }
}
