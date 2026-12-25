import SwiftUI
import SwiftData
import SpokenKit

/// Universal capture. One field, one button, no decisions.
///
/// Classification is deliberately absent from this screen. Making someone
/// choose a project before they can write "call the electrician" is how inboxes
/// stop getting used. Everything lands unsorted and gets sorted later.
struct QuickCaptureView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    @State private var text = ""
    @State private var kind: CaptureKind = .unsorted
    @State private var recentlyCaptured: [String] = []
    @FocusState private var isFocused: Bool

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: Theme.Spacing.l) {
                TextField("What's on your mind?", text: $text, axis: .vertical)
                    .font(Theme.Typography.title)
                    .textFieldStyle(.plain)
                    .lineLimit(1...5)
                    .focused($isFocused)
                    .submitLabel(.done)
                    .onSubmit(capture)

                // Offered, never required. Unsorted is a perfectly good answer.
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: Theme.Spacing.s) {
                        ForEach(CaptureKind.allCases, id: \.self) { option in
                            Button {
                                kind = option
                                Haptics.selection()
                            } label: {
                                Chip(
                                    title: option.title,
                                    symbolName: option.symbolName,
                                    token: option == kind ? .blue : .slate,
                                    isFilled: option == kind
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }

                if !recentlyCaptured.isEmpty {
                    VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
                        Text("Just added")
                            .font(Theme.Typography.caption)
                            .foregroundStyle(Theme.Colors.textTertiary)
                        ForEach(recentlyCaptured, id: \.self) { item in
                            Label(item, systemImage: "checkmark")
                                .font(Theme.Typography.caption)
                                .foregroundStyle(Theme.Colors.textSecondary)
                                .lineLimit(1)
                        }
                    }
                    .transition(.opacity)
                }

                Spacer(minLength: 0)
            }
            .padding(Theme.Spacing.l)
            .background(Theme.Colors.background)
            .navigationTitle("Capture")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add", action: capture)
                        .fontWeight(.semibold)
                        .disabled(trimmed.isEmpty)
                }
            }
            .onAppear { isFocused = true }
        }
        .presentationDetents([.medium, .large])
    }

    private var trimmed: String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Saves and clears, keeping focus so several thoughts can go in at once.
    private func capture() {
        guard !trimmed.isEmpty else { return }
        let item = CaptureItem(text: trimmed, kind: kind)
        context.insert(item)
        try? context.save()

        withAnimation(Theme.Motion.quick) {
            recentlyCaptured.insert(trimmed, at: 0)
            recentlyCaptured = Array(recentlyCaptured.prefix(3))
        }
        Haptics.light()
        text = ""
        kind = .unsorted
        isFocused = true
    }
}

#Preview {
    QuickCaptureView()
        .modelContainer(SpokenContainer.previewContainer())
}
