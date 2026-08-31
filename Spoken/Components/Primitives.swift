import SwiftUI

/// The standard container. One soft shadow, one radius, one padding scale.
struct Card<Content: View>: View {
    var padding: CGFloat = Theme.Spacing.l
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                Theme.Colors.surface,
                in: RoundedRectangle(cornerRadius: Theme.Radius.card, style: .continuous)
            )
            .shadow(color: Theme.Shadow.color, radius: Theme.Shadow.radius, y: Theme.Shadow.y)
    }
}

struct SectionHeader: View {
    let title: String
    var subtitle: String?
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: Theme.Spacing.xxs) {
                Text(title)
                    .font(Theme.Typography.sectionHeader)
                    .foregroundStyle(Theme.Colors.textPrimary)
                if let subtitle {
                    Text(subtitle)
                        .font(Theme.Typography.caption)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
            }
            Spacer(minLength: Theme.Spacing.s)
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.accent)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }
}

/// Every screen has one of these. An empty screen should say what to do next,
/// not just report that there is nothing here.
struct EmptyStateView: View {
    let symbolName: String
    let title: String
    let message: String
    var actionTitle: String?
    var action: (() -> Void)?
    var showsMascot: Bool = false

    var body: some View {
        VStack(spacing: Theme.Spacing.m) {
            if showsMascot {
                MascotView(size: 56, expression: .calm)
            } else {
                Image(systemName: symbolName)
                    .font(.system(size: 34, weight: .light))
                    .foregroundStyle(Theme.Colors.textTertiary)
            }
            Text(title)
                .font(Theme.Typography.cardTitle)
                .foregroundStyle(Theme.Colors.textPrimary)
                .multilineTextAlignment(.center)
            Text(message)
                .font(Theme.Typography.callout)
                .foregroundStyle(Theme.Colors.textSecondary)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(SoftButtonStyle())
                    .padding(.top, Theme.Spacing.xs)
            }
        }
        .frame(maxWidth: 320)
        .padding(Theme.Spacing.xl)
        .frame(maxWidth: .infinity)
    }
}

/// The house button: a soft tinted capsule with a large tap target.
struct SoftButtonStyle: ButtonStyle {
    var token: PaletteToken = .blue
    var isProminent: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(Theme.Typography.callout.weight(.semibold))
            .foregroundStyle(isProminent ? Color.white : token.color)
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.vertical, Theme.Spacing.m)
            .frame(minHeight: 44)
            .background(
                Capsule(style: .continuous)
                    .fill(isProminent ? token.color : token.soft)
            )
            .opacity(configuration.isPressed ? 0.75 : 1)
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(Theme.Motion.quick, value: configuration.isPressed)
    }
}

/// A small labelled capsule. The base for project, role, area and tag chips.
struct Chip: View {
    let title: String
    var symbolName: String?
    var token: PaletteToken = .slate
    var isFilled: Bool = true

    var body: some View {
        HStack(spacing: Theme.Spacing.xs) {
            if let symbolName {
                Image(systemName: symbolName)
                    .font(.caption2)
            }
            Text(title)
                .font(Theme.Typography.badge)
                .lineLimit(1)
        }
        .foregroundStyle(token.color)
        .padding(.horizontal, Theme.Spacing.s)
        .padding(.vertical, Theme.Spacing.xs)
        .background {
            if isFilled {
                Capsule(style: .continuous).fill(token.soft)
            } else {
                Capsule(style: .continuous).stroke(token.color.opacity(0.35), lineWidth: 1)
            }
        }
    }
}

/// A ring showing progress from 0 to 1, optionally labelled inside.
struct ProgressRing: View {
    let progress: Double
    var size: CGFloat = 44
    var lineWidth: CGFloat = 5
    var token: PaletteToken = .blue
    var label: String?

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var clamped: Double { min(max(progress, 0), 1) }

    var body: some View {
        ZStack {
            Circle()
                .stroke(token.soft, lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: clamped)
                .stroke(token.color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(reduceMotion ? nil : Theme.Motion.gentle, value: clamped)
            if let label {
                Text(label)
                    .font(.system(size: size * 0.28, design: .rounded).weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(Theme.Colors.textPrimary)
            }
        }
        .frame(width: size, height: size)
        .accessibilityElement()
        .accessibilityLabel(label ?? "Progress")
        .accessibilityValue("\(Int((clamped * 100).rounded())) percent")
    }
}

/// A thin horizontal bar. Used wherever a ring would be too heavy.
struct ProgressBar: View {
    let progress: Double
    var token: PaletteToken = .blue
    var height: CGFloat = 6

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var clamped: Double { min(max(progress, 0), 1) }

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(token.soft)
                Capsule()
                    .fill(token.color)
                    .frame(width: max(0, proxy.size.width * clamped))
                    .animation(reduceMotion ? nil : Theme.Motion.gentle, value: clamped)
            }
        }
        .frame(height: height)
        .accessibilityElement()
        .accessibilityValue("\(Int((clamped * 100).rounded())) percent")
    }
}
