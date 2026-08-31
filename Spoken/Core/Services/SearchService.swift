import Foundation
import SwiftData
import SpokenKit

/// One search hit, flattened so results from different entities can share a list.
struct SearchResult: Identifiable, Hashable {
    enum Kind: String, CaseIterable {
        case task, project, goal, purchase, note, role, area, kpi

        var title: String {
            switch self {
            case .task: return "Tasks"
            case .project: return "Projects"
            case .goal: return "Goals"
            case .purchase: return "Purchases"
            case .note: return "Notes"
            case .role: return "Roles"
            case .area: return "Life areas"
            case .kpi: return "Numbers"
            }
        }

        var symbolName: String {
            switch self {
            case .task: return "checkmark.circle"
            case .project: return "folder"
            case .goal: return "target"
            case .purchase: return "cart"
            case .note: return "note.text"
            case .role: return "person"
            case .area: return "circle.hexagongrid"
            case .kpi: return "chart.line.uptrend.xyaxis"
            }
        }
    }

    var id: UUID
    var kind: Kind
    var title: String
    var subtitle: String
    var token: PaletteToken
}

/// Global search across everything the user has written down.
///
/// Matching happens in memory rather than through `#Predicate`, because the
/// query spans eight unrelated entities and a diacritic- and case-insensitive
/// match is what a person expects from a search field. The data set is a single
/// person's, so this stays comfortably fast.
@MainActor
struct SearchService {
    let context: ModelContext

    init(context: ModelContext) {
        self.context = context
    }

    func search(_ query: String, limitPerKind: Int = 8) -> [SearchResult.Kind: [SearchResult]] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard needle.count >= 1 else { return [:] }

        var grouped: [SearchResult.Kind: [SearchResult]] = [:]

        let tasks = fetch(TaskItem.self).filter {
            matches(needle, $0.title, $0.detail, $0.notes)
        }
        grouped[.task] = Array(tasks.prefix(limitPerKind)).map {
            SearchResult(
                id: $0.id,
                kind: .task,
                title: $0.title,
                subtitle: $0.project?.name ?? $0.status.title,
                token: $0.project?.colorToken ?? $0.signalBand.color
            )
        }

        let projects = fetch(Project.self).filter { matches(needle, $0.name, $0.detail) }
        grouped[.project] = Array(projects.prefix(limitPerKind)).map {
            SearchResult(id: $0.id, kind: .project, title: $0.name, subtitle: $0.status.title, token: $0.colorToken)
        }

        let goals = fetch(Goal.self).filter { matches(needle, $0.title, $0.detail, $0.motivation) }
        grouped[.goal] = Array(goals.prefix(limitPerKind)).map {
            SearchResult(id: $0.id, kind: .goal, title: $0.title, subtitle: $0.status.title, token: $0.colorToken)
        }

        let purchases = fetch(PurchaseItem.self).filter { matches(needle, $0.name, $0.detail, $0.vendor) }
        grouped[.purchase] = Array(purchases.prefix(limitPerKind)).map {
            SearchResult(
                id: $0.id,
                kind: .purchase,
                title: $0.name,
                subtitle: Format.money($0.total, code: $0.currencyCode),
                token: $0.status.color
            )
        }

        let notes = fetch(Note.self).filter { matches(needle, $0.title, $0.body) }
        grouped[.note] = Array(notes.prefix(limitPerKind)).map {
            SearchResult(
                id: $0.id,
                kind: .note,
                title: $0.title.isEmpty ? String($0.body.prefix(40)) : $0.title,
                subtitle: $0.project?.name ?? "",
                token: $0.project?.colorToken ?? .slate
            )
        }

        let roles = fetch(Role.self).filter { matches(needle, $0.name, $0.detail) }
        grouped[.role] = Array(roles.prefix(limitPerKind)).map {
            SearchResult(id: $0.id, kind: .role, title: $0.name, subtitle: "Role", token: $0.colorToken)
        }

        let areas = fetch(LifeArea.self).filter { matches(needle, $0.name, $0.detail) }
        grouped[.area] = Array(areas.prefix(limitPerKind)).map {
            SearchResult(id: $0.id, kind: .area, title: $0.name, subtitle: "Life area", token: $0.colorToken)
        }

        let kpis = fetch(KPI.self).filter { matches(needle, $0.name, $0.detail) }
        grouped[.kpi] = Array(kpis.prefix(limitPerKind)).map {
            SearchResult(
                id: $0.id,
                kind: .kpi,
                title: $0.name,
                subtitle: Format.metric($0.currentValue, unit: $0.unit),
                token: $0.project?.colorToken ?? .slate
            )
        }

        return grouped.filter { !$0.value.isEmpty }
    }

    private func fetch<T: PersistentModel>(_ type: T.Type) -> [T] {
        (try? context.fetch(FetchDescriptor<T>())) ?? []
    }

    /// Case- and diacritic-insensitive substring match across several fields.
    private func matches(_ needle: String, _ fields: String...) -> Bool {
        fields.contains { field in
            !field.isEmpty && field.range(
                of: needle,
                options: [.caseInsensitive, .diacriticInsensitive]
            ) != nil
        }
    }
}
