import SwiftUI

/// A firefly: a small light that shows up when it has something worth saying.
///
/// Drawn in SwiftUI rather than shipped as art, so it inherits the palette,
/// scales with Dynamic Type and costs nothing in the bundle. It is deliberately
/// abstract — no face beyond two dots — which keeps it from tipping into
/// cartoon territory.
struct MascotView: View {
    enum Expression {
        case calm
        case pleased
        case celebrating
        case thinking
        case concerned

        var glow: PaletteToken {
            switch self {
            case .calm: return .blue
            case .pleased: return .mint
            case .celebrating: return .yellow
            case .thinking: return .lavender
            case .concerned: return .peach
            }
        }
    }

    var size: CGFloat = 40
    var expression: Expression = .calm
    var isAnimating: Bool = true

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulse = false

    private var shouldAnimate: Bool { isAnimating && !reduceMotion }

    var body: some View {
        ZStack {
            // The glow carries the mood; the body stays constant.
            Circle()
                .fill(expression.glow.color.opacity(0.18))
                .frame(width: size, height: size)
                .scaleEffect(shouldAnimate && pulse ? 1.12 : 1)
                .blur(radius: size * 0.08)

            Circle()
                .fill(expression.glow.color.opacity(0.32))
                .frame(width: size * 0.72, height: size * 0.72)

            Circle()
                .fill(expression.glow.color)
                .frame(width: size * 0.46, height: size * 0.46)

            // Two small eyes, offset slightly so it reads as looking at you.
            HStack(spacing: size * 0.1) {
                eye
                eye
            }
            .offset(y: -size * 0.02)
        }
        .frame(width: size, height: size)
        .onAppear {
            guard shouldAnimate else { return }
            withAnimation(.easeInOut(duration: 2.2).repeatForever(autoreverses: true)) {
                pulse = true
            }
        }
        .accessibilityHidden(true)
    }

    private var eye: some View {
        Capsule()
            .fill(Color.black.opacity(0.55))
            .frame(width: size * 0.06, height: size * 0.09)
    }
}

/// A line from the mascot. Short, calm, and never more than one at a time.
struct MascotMessageView: View {
    let message: String
    var expression: MascotView.Expression = .calm

    var body: some View {
        HStack(alignment: .center, spacing: Theme.Spacing.m) {
            MascotView(size: 34, expression: expression)
            Text(message)
                .font(Theme.Typography.callout)
                .foregroundStyle(Theme.Colors.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(.vertical, Theme.Spacing.xs)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(message)
    }
}
