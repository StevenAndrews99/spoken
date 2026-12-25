import SwiftUI
import SpokenKit

/// Shows how strong a task's signal is.
///
/// High signal is stated plainly; low signal and noise are drawn quietly in a
/// neutral grey. Noise is a judgement about timing, not about worth, and the
/// styling has to carry that or the whole idea curdles.
struct SignalBadge: View {
    let band: SignalBand
    var score: Double?
    var isOverridden: Bool = false
    var style: Style = .compact

    enum Style {
        case compact
        case full
        /// Just a coloured dot, for dense rows.
        case dot
    }

    var body: some View {
        switch style {
        case .dot:
            Circle()
                .fill(band.color.color)
                .frame(width: 8, height: 8)
                .opacity(band.isProminent ? 1 : 0.45)
                .accessibilityLabel(accessibilityLabel)

        case .compact:
            Chip(
                title: band.shortTitle,
                symbolName: isOverridden ? "hand.raised" : band.symbolName,
                token: band.color,
                isFilled: band.isProminent
            )
            .accessibilityLabel(accessibilityLabel)

        case .full:
            HStack(spacing: Theme.Spacing.s) {
                Image(systemName: isOverridden ? "hand.raised" : band.symbolName)
                    .font(.footnote.weight(.semibold))
                VStack(alignment: .leading, spacing: 1) {
                    Text(band.title)
                        .font(Theme.Typography.badge)
                    if let score {
                        Text("\(Int(score.rounded()))")
                            .font(Theme.Typography.caption)
                            .monospacedDigit()
                            .foregroundStyle(Theme.Colors.textTertiary)
                    }
                }
            }
            .foregroundStyle(band.color.color)
            .padding(.horizontal, Theme.Spacing.m)
            .padding(.vertical, Theme.Spacing.s)
            .background(Capsule(style: .continuous).fill(band.color.soft))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityLabel)
        }
    }

    private var accessibilityLabel: String {
        var label = band.title
        if let score { label += ", score \(Int(score.rounded())) out of 100" }
        if isOverridden { label += ", set by you" }
        return label
    }
}

/// The five-state momentum readout for a project.
struct MomentumIndicator: View {
    let state: MomentumState
    var score: Double?
    var trend: Double?
    var showsLabel: Bool = true

    var body: some View {
        HStack(spacing: Theme.Spacing.xs) {
            Image(systemName: state.symbolName)
                .font(.caption.weight(.semibold))
            if showsLabel {
                Text(state.title)
                    .font(Theme.Typography.badge)
            }
        }
        .foregroundStyle(state.color.color)
        .padding(.horizontal, Theme.Spacing.s)
        .padding(.vertical, Theme.Spacing.xs)
        .background(Capsule(style: .continuous).fill(state.color.soft))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Momentum: \(state.title). \(state.summary)")
    }
}
