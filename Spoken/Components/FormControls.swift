import SwiftUI
import SpokenKit

/// How consequential the outcome is. Phrased as a question about the outcome,
/// not as a priority flag, because that is what the Signal Engine reads it as.
struct PriorityPicker: View {
    @Binding var importance: Priority
    var title: String = "How much does this matter?"

    var body: some View {
        Picker(title, selection: $importance) {
            ForEach([Priority.low, .normal, .high, .critical], id: \.self) { priority in
                Text(priority.title).tag(priority)
            }
        }
        .pickerStyle(.segmented)
    }
}

/// A date field that starts empty and can be cleared again. Most tasks do not
/// have a real deadline, and inventing one for them is what makes a list start
/// lying to you.
struct OptionalDatePicker: View {
    let title: String
    @Binding var date: Date?
    var displayComponents: DatePickerComponents = .date

    @State private var draft = Date()

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xs) {
            Toggle(title, isOn: Binding(
                get: { date != nil },
                set: { isOn in
                    date = isOn ? draft : nil
                }
            ))
            if let current = date {
                DatePicker(
                    title,
                    selection: Binding(
                        get: { current },
                        set: { newValue in
                            date = newValue
                            draft = newValue
                        }
                    ),
                    displayedComponents: displayComponents
                )
                .labelsHidden()
                .datePickerStyle(.compact)
            }
        }
        .onAppear { if let date { draft = date } }
    }
}

/// A time estimate in the steps people actually think in.
struct DurationStepper: View {
    @Binding var minutes: Double
    var title: String = "Estimate"

    private let steps: [Double] = [5, 10, 15, 30, 45, 60, 90, 120, 180, 240]

    var body: some View {
        HStack {
            Text(title)
            Spacer()
            Menu {
                ForEach(steps, id: \.self) { value in
                    Button(Format.duration(value * 60)) { minutes = value }
                }
            } label: {
                Text(Format.duration(minutes * 60))
                    .font(Theme.Typography.callout)
                    .foregroundStyle(Theme.Colors.accent)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Picks a colour from the palette. No free-form colour wells: the restrained
/// set is what keeps a screenful of projects from turning into confetti.
struct PaletteTokenPicker: View {
    @Binding var token: PaletteToken

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Theme.Spacing.m) {
                ForEach(PaletteToken.allCases, id: \.self) { option in
                    Button {
                        token = option
                        Haptics.selection()
                    } label: {
                        Circle()
                            .fill(option.color)
                            .frame(width: 30, height: 30)
                            .overlay {
                                if option == token {
                                    Circle().stroke(Theme.Colors.textPrimary, lineWidth: 2).padding(-3)
                                }
                            }
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(option.title)
                    .accessibilityAddTraits(option == token ? .isSelected : [])
                }
            }
            .padding(.vertical, Theme.Spacing.xs)
        }
    }
}

/// A small set of SF Symbols suitable for projects, roles and areas.
struct SymbolPicker: View {
    @Binding var symbolName: String
    var token: PaletteToken = .blue

    private let symbols = [
        "folder", "network", "app.badge", "music.note", "airplane", "house",
        "briefcase", "heart", "person", "person.2", "figure.run", "brain",
        "book", "dollarsign.circle", "sparkles", "leaf", "camera", "wrench",
        "paintbrush", "cart", "target", "graduationcap", "bubble.left", "gamecontroller"
    ]

    private let columns = [GridItem(.adaptive(minimum: 52), spacing: Theme.Spacing.s)]

    var body: some View {
        LazyVGrid(columns: columns, spacing: Theme.Spacing.s) {
            ForEach(symbols, id: \.self) { symbol in
                Button {
                    symbolName = symbol
                    Haptics.selection()
                } label: {
                    Image(systemName: symbol)
                        .font(.title3)
                        .foregroundStyle(symbol == symbolName ? Color.white : token.color)
                        .frame(width: 44, height: 44)
                        .background(
                            RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous)
                                .fill(symbol == symbolName ? token.color : token.soft)
                        )
                }
                .buttonStyle(.plain)
                .accessibilityLabel(symbol)
                .accessibilityAddTraits(symbol == symbolName ? .isSelected : [])
            }
        }
    }
}

/// A labelled figure, used across the dashboards.
struct StatTile: View {
    let value: String
    let label: String
    var caption: String?
    var token: PaletteToken = .blue

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
            Text(value)
                .font(Theme.Typography.metric)
                .foregroundStyle(Theme.Colors.textPrimary)
            Text(label)
                .font(Theme.Typography.caption)
                .foregroundStyle(Theme.Colors.textSecondary)
            if let caption {
                Text(caption)
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(Theme.Spacing.m)
        .background(token.soft, in: RoundedRectangle(cornerRadius: Theme.Radius.medium, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(value) \(label)")
    }
}
