import Foundation

/// One spoke of the Personal Wheel: a role or life area the user has chosen to
/// keep an eye on.
public struct WheelSpoke: Sendable, Equatable, Identifiable {
    public enum Kind: String, Codable, Sendable { case role, area }
    public enum Status: Sendable, Equatable {
        case onTrack
        case underAttended(gap: Double)
        case overAttended(gap: Double)

        public var title: String {
            switch self {
            case .onTrack: return "On track"
            case .underAttended: return "Less than you intended"
            case .overAttended: return "More than you intended"
            }
        }
    }

    public var id: UUID
    public var name: String
    public var kind: Kind
    /// Share of attention the user *said* they wanted here, 0...1.
    public var intendedShare: Double
    /// Share of tracked effort that actually landed here, 0...1.
    public var actualShare: Double
    public var effort: TimeInterval

    public init(
        id: UUID,
        name: String,
        kind: Kind,
        intendedShare: Double,
        actualShare: Double,
        effort: TimeInterval
    ) {
        self.id = id
        self.name = name
        self.kind = kind
        self.intendedShare = intendedShare
        self.actualShare = actualShare
        self.effort = effort
    }

    public var delta: Double { (actualShare - intendedShare).rounded(places: 4) }

    /// Tolerance is proportional, so a 5% intention is not flagged for the same
    /// absolute drift as a 40% one.
    public var status: Status {
        let tolerance = max(0.05, intendedShare * 0.35)
        if delta < -tolerance { return .underAttended(gap: -delta) }
        if delta > tolerance { return .overAttended(gap: delta) }
        return .onTrack
    }
}

/// Intended attention versus actual attention.
///
/// The point is emphatically *not* that every spoke should be equal. It is that
/// the user gets to declare a shape, and then see whether their week matched it.
public struct PersonalWheel: Sendable, Equatable {
    public var spokes: [WheelSpoke]
    public var trackedEffort: TimeInterval
    public var intentionalEffort: TimeInterval

    public init(spokes: [WheelSpoke], trackedEffort: TimeInterval, intentionalEffort: TimeInterval = 0) {
        self.spokes = spokes
        self.trackedEffort = trackedEffort
        self.intentionalEffort = intentionalEffort
    }

    /// 0...100. How closely the week's shape matched the intended shape.
    ///
    /// Derived from total variation distance between the two distributions, so
    /// it is a genuine similarity measure rather than an average of gaps.
    public var alignmentScore: Double {
        guard trackedEffort > 0, !spokes.isEmpty else { return 0 }
        let distance = spokes.reduce(0) { $0 + abs($1.delta) } / 2
        return Scoring.clamp((1 - distance) * 100, 0...100).rounded(places: 1)
    }

    public var mostNeglected: WheelSpoke? {
        // With no tracked effort every spoke looks neglected, which says
        // nothing useful. Stay quiet until there is something to report.
        guard hasData else { return nil }
        return spokes
            .filter { if case .underAttended = $0.status { return true } else { return false } }
            .max { $0.intendedShare - $0.actualShare < $1.intendedShare - $1.actualShare }
    }

    public var hasData: Bool { trackedEffort > 0 }
}

/// Effort attributed to one spoke. A task linked to two roles splits its time
/// between them rather than double-counting it.
public struct EffortAllocation: Sendable, Equatable {
    public var spokeID: UUID
    public var duration: TimeInterval

    public init(spokeID: UUID, duration: TimeInterval) {
        self.spokeID = spokeID
        self.duration = duration
    }
}

/// The declared shape of a user's wheel.
public struct WheelIntention: Sendable, Equatable, Identifiable {
    public var id: UUID
    public var name: String
    public var kind: WheelSpoke.Kind
    /// Relative weight. Weights are normalised, so the user can enter 30/25/15
    /// without them having to add up to anything in particular.
    public var weight: Double

    public init(id: UUID, name: String, kind: WheelSpoke.Kind, weight: Double) {
        self.id = id
        self.name = name
        self.kind = kind
        self.weight = max(0, weight)
    }
}

public struct PersonalWheelBuilder: Sendable {
    public init() {}

    public func build(
        intentions: [WheelIntention],
        allocations: [EffortAllocation],
        intentionalEffort: TimeInterval = 0
    ) -> PersonalWheel {
        var effortBySpoke: [UUID: TimeInterval] = [:]
        for allocation in allocations where allocation.duration > 0 {
            effortBySpoke[allocation.spokeID, default: 0] += allocation.duration
        }

        // Effort against spokes the user is not currently tracking still counts
        // toward the total, otherwise the shares would silently inflate.
        let trackedEffort = allocations.reduce(0) { $0 + max(0, $1.duration) }
        let totalWeight = intentions.reduce(0) { $0 + $1.weight }

        let spokes = intentions.map { intention in
            WheelSpoke(
                id: intention.id,
                name: intention.name,
                kind: intention.kind,
                intendedShare: totalWeight > 0 ? (intention.weight / totalWeight).rounded(places: 4) : 0,
                actualShare: trackedEffort > 0
                    ? ((effortBySpoke[intention.id] ?? 0) / trackedEffort).rounded(places: 4)
                    : 0,
                effort: effortBySpoke[intention.id] ?? 0
            )
        }

        return PersonalWheel(
            spokes: spokes,
            trackedEffort: trackedEffort,
            intentionalEffort: intentionalEffort
        )
    }
}
