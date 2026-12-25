import Foundation
import SwiftData
import SpokenKit

/// Something the user wrote down before deciding what it was.
///
/// A separate entity from `TaskItem` on purpose. Forcing every capture into a
/// task shape is what makes most inboxes feel like paperwork; here the only
/// required field is the text itself, and classification is a later, separate
/// act.
@Model
final class CaptureItem {
    var id: UUID = UUID()
    var text: String = ""
    var note: String = ""
    var kindRaw: String = CaptureKind.unsorted.rawValue
    var createdAt: Date = Date()
    var processedAt: Date?
    /// Set once this became a task, goal, project or purchase, so the inbox can
    /// show where a thought ended up.
    var resultingItemID: UUID?

    init(text: String, kind: CaptureKind = .unsorted) {
        self.text = text
        self.kindRaw = kind.rawValue
    }

    var kind: CaptureKind {
        get { CaptureKind(rawValue: kindRaw) ?? .unsorted }
        set { kindRaw = newValue.rawValue }
    }

    var isProcessed: Bool { processedAt != nil }
}

@Model
final class Note {
    var id: UUID = UUID()
    var title: String = ""
    var body: String = ""
    var createdAt: Date = Date()
    var updatedAt: Date = Date()

    var project: Project?

    init(title: String = "", body: String = "") {
        self.title = title
        self.body = body
    }
}

/// A link or file kept alongside a project.
@Model
final class Resource {
    var id: UUID = UUID()
    var title: String = ""
    var urlString: String = ""
    var detail: String = ""
    var createdAt: Date = Date()

    var project: Project?

    init(title: String, urlString: String = "", detail: String = "") {
        self.title = title
        self.urlString = urlString
        self.detail = detail
    }

    var url: URL? { URL(string: urlString) }

    /// Host shown as the vendor or source label, without the `www.`.
    var displayHost: String? {
        guard let host = url?.host() else { return nil }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }
}
