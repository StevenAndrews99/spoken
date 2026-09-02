import SwiftUI
import SpokenKit

/// The Personal Wheel.
///
/// Each spoke's *angular width* is the share of attention the user said they
/// wanted; its *length* is how much of that intention the week actually
/// delivered. A wheel where every wedge reaches the dashed ring is a week that
/// matched its intentions — which is the only thing this chart claims. It does
/// not say the spokes should be equal.
struct WheelChart: View {
    let wheel: PersonalWheel
    var size: CGFloat = 220
    /// The colour each role or area was given elsewhere in the app, so a spoke
    /// looks the same here as it does on a task chip.
    var colors: [UUID: PaletteToken] = [:]

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var appeared = false

    /// A wedge reaching this fraction of the radius met its intention exactly.
    private let referenceRadius: CGFloat = 0.68
    /// Beyond this, extra effort stops extending the wedge — over-attending one
    /// area should read as "more than planned", not as a prize.
    private let maximumFill: Double = 1.5

    private var spokes: [WheelSpoke] {
        wheel.spokes.filter { $0.intendedShare > 0 }
    }

    var body: some View {
        ZStack {
            Canvas { context, canvasSize in
                let centre = CGPoint(x: canvasSize.width / 2, y: canvasSize.height / 2)
                let radius = min(canvasSize.width, canvasSize.height) / 2

                drawReferenceRing(in: context, centre: centre, radius: radius)
                drawSpokes(in: context, centre: centre, radius: radius)
                drawHub(in: context, centre: centre, radius: radius)
            }
            .frame(width: size, height: size)

            if !wheel.hasData {
                Text("Nothing tracked yet")
                    .font(Theme.Typography.caption)
                    .foregroundStyle(Theme.Colors.textTertiary)
                    .padding(.top, size * 0.55)
            }
        }
        .frame(width: size, height: size)
        .onAppear {
            guard !reduceMotion else { appeared = true; return }
            withAnimation(Theme.Motion.gentle.delay(0.05)) { appeared = true }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Personal wheel")
        .accessibilityValue(accessibilitySummary)
    }

    private func drawReferenceRing(in context: GraphicsContext, centre: CGPoint, radius: CGFloat) {
        let ringRadius = radius * referenceRadius
        let path = Path(ellipseIn: CGRect(
            x: centre.x - ringRadius,
            y: centre.y - ringRadius,
            width: ringRadius * 2,
            height: ringRadius * 2
        ))
        context.stroke(
            path,
            with: .color(Theme.Colors.separator),
            style: StrokeStyle(lineWidth: 1, dash: [3, 4])
        )
    }

    private func drawSpokes(in context: GraphicsContext, centre: CGPoint, radius: CGFloat) {
        var startAngle = Angle.degrees(-90)
        let progress = appeared ? 1.0 : 0.0
        // A small gap between wedges so adjacent spokes stay distinguishable.
        let gap = Angle.degrees(spokes.count > 1 ? 1.5 : 0)

        for spoke in spokes {
            let sweep = Angle.degrees(360 * spoke.intendedShare)
            let fill = spoke.intendedShare > 0
                ? min(spoke.actualShare / spoke.intendedShare, maximumFill)
                : 0
            let wedgeRadius = radius * referenceRadius * CGFloat(fill) * progress

            if wedgeRadius > 1 {
                var path = Path()
                path.move(to: centre)
                path.addArc(
                    center: centre,
                    radius: wedgeRadius,
                    startAngle: startAngle + gap / 2,
                    endAngle: startAngle + sweep - gap / 2,
                    clockwise: false
                )
                path.closeSubpath()

                context.fill(path, with: .color(token(for: spoke).color.opacity(0.85)))
            }

            // A faint outline at the reference radius shows the intended share
            // even when nothing landed there this week.
            var outline = Path()
            outline.move(to: centre)
            outline.addArc(
                center: centre,
                radius: radius * referenceRadius,
                startAngle: startAngle + gap / 2,
                endAngle: startAngle + sweep - gap / 2,
                clockwise: false
            )
            outline.closeSubpath()
            context.stroke(
                outline,
                with: .color(token(for: spoke).color.opacity(0.25)),
                lineWidth: 1
            )

            startAngle += sweep
        }
    }

    private func drawHub(in context: GraphicsContext, centre: CGPoint, radius: CGFloat) {
        let hubRadius = radius * 0.1
        let path = Path(ellipseIn: CGRect(
            x: centre.x - hubRadius,
            y: centre.y - hubRadius,
            width: hubRadius * 2,
            height: hubRadius * 2
        ))
        context.fill(path, with: .color(Theme.Colors.surface))
        context.stroke(path, with: .color(Theme.Colors.separator), lineWidth: 1)
    }

    private func token(for spoke: WheelSpoke) -> PaletteToken {
        if let assigned = colors[spoke.id] { return assigned }

        // Fallback for a spoke with no colour of its own. Derived from the
        // identifier's bytes rather than `hashValue`, which Swift seeds per
        // process — that would repaint the whole wheel on every launch.
        let palette: [PaletteToken] = [.blue, .sage, .peach, .lavender, .mint, .clay, .yellow, .rose, .slate, .sand]
        let byte = withUnsafeBytes(of: spoke.id.uuid) { $0.first ?? 0 }
        return palette[Int(byte) % palette.count]
    }

    private var accessibilitySummary: String {
        guard wheel.hasData else { return "No effort tracked yet this week." }
        let parts = spokes.prefix(6).map { spoke in
            "\(spoke.name), \(Int((spoke.actualShare * 100).rounded())) percent of your effort against \(Int((spoke.intendedShare * 100).rounded())) percent intended"
        }
        return parts.joined(separator: ". ")
    }
}

/// The legend that sits under the wheel, naming each spoke and how it went.
struct WheelLegend: View {
    let wheel: PersonalWheel
    var colors: [UUID: PaletteToken] = [:]

    var body: some View {
        VStack(spacing: Theme.Spacing.s) {
            ForEach(wheel.spokes.filter { $0.intendedShare > 0 }) { spoke in
                HStack(spacing: Theme.Spacing.s) {
                    Circle()
                        .fill((colors[spoke.id] ?? .slate).color)
                        .frame(width: 8, height: 8)
                    Text(spoke.name)
                        .font(Theme.Typography.callout)
                        .foregroundStyle(Theme.Colors.textPrimary)
                    Spacer(minLength: Theme.Spacing.s)
                    Text("\(Int((spoke.actualShare * 100).rounded()))% of \(Int((spoke.intendedShare * 100).rounded()))%")
                        .font(Theme.Typography.caption)
                        .monospacedDigit()
                        .foregroundStyle(Theme.Colors.textSecondary)
                    statusMark(for: spoke)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    @ViewBuilder
    private func statusMark(for spoke: WheelSpoke) -> some View {
        switch spoke.status {
        case .onTrack:
            Image(systemName: "checkmark")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(PaletteToken.sage.color)
                .accessibilityLabel("on track")
        case .underAttended:
            Image(systemName: "arrow.down")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(Theme.Colors.textTertiary)
                .accessibilityLabel("less than intended")
        case .overAttended:
            Image(systemName: "arrow.up")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(PaletteToken.clay.color)
                .accessibilityLabel("more than intended")
        }
    }
}
