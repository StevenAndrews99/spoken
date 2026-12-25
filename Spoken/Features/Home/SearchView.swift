import SwiftUI
import SwiftData
import SpokenKit

/// Global search, grouped by what each result is.
struct SearchView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var query = ""
    @State private var results: [SearchResult.Kind: [SearchResult]] = [:]

    private var orderedKinds: [SearchResult.Kind] {
        SearchResult.Kind.allCases.filter { !(results[$0]?.isEmpty ?? true) }
    }

    var body: some View {
        NavigationStack {
            Group {
                if query.isEmpty {
                    EmptyStateView(
                        symbolName: "magnifyingglass",
                        title: "Find anything",
                        message: "Tasks, projects, goals, purchases, notes, roles, life areas and the numbers you track."
                    )
                } else if orderedKinds.isEmpty {
                    EmptyStateView(
                        symbolName: "magnifyingglass",
                        title: "Nothing matches",
                        message: "Try a shorter or different word."
                    )
                } else {
                    List {
                        ForEach(orderedKinds, id: \.self) { kind in
                            Section(kind.title) {
                                ForEach(results[kind] ?? []) { result in
                                    HStack(spacing: Theme.Spacing.m) {
                                        Image(systemName: result.kind.symbolName)
                                            .foregroundStyle(result.token.color)
                                            .frame(width: 24)
                                        VStack(alignment: .leading, spacing: 1) {
                                            Text(result.title)
                                                .font(Theme.Typography.callout)
                                                .foregroundStyle(Theme.Colors.textPrimary)
                                                .lineLimit(1)
                                            if !result.subtitle.isEmpty {
                                                Text(result.subtitle)
                                                    .font(Theme.Typography.caption)
                                                    .foregroundStyle(Theme.Colors.textTertiary)
                                                    .lineLimit(1)
                                            }
                                        }
                                        Spacer(minLength: 0)
                                    }
                                    .frame(minHeight: 44)
                                    .accessibilityElement(children: .combine)
                                }
                            }
                        }
                    }
                    .listStyle(.insetGrouped)
                }
            }
            .background(Theme.Colors.background)
            .navigationTitle("Search")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always))
            .onChange(of: query) { _, newValue in
                results = SearchService(context: context).search(newValue)
            }
        }
    }
}
