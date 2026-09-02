import Foundation
import SwiftData
import SpokenKit

/// The person using the app, and the shape they want their life to have.
@Model
final class UserProfile {
    var id: UUID = UUID()
    var displayName: String = ""
    var createdAt: Date = Date()
    var hasCompletedOnboarding: Bool = false
    var planningRhythmRaw: String = PlanningRhythm.dailyAndWeekly.rawValue

    /// Hours the user is willing to give to planned work on a normal day.
    /// Used to tell them when they have planned more than the day can hold.
    var workingDayStartHour: Int = 9
    var workingDayEndHour: Int = 18
    /// 1 = Sunday, matching `Calendar`.
    var weekStartsOn: Int = 2
    /// Weekday the weekly plan is prompted on.
    var weeklyPlanningWeekday: Int = 1
    /// Weekday the weekly review is prompted on.
    var weeklyReviewWeekday: Int = 7

    var showsMascot: Bool = true
    /// Persisted so scoring stays stable across launches and can be tuned.
    var signalWeightsData: Data?

    init(displayName: String = "") {
        self.displayName = displayName
    }

    var planningRhythm: PlanningRhythm {
        get { PlanningRhythm(rawValue: planningRhythmRaw) ?? .dailyAndWeekly }
        set { planningRhythmRaw = newValue.rawValue }
    }

    var signalWeights: SignalWeights {
        get {
            guard let signalWeightsData,
                  let decoded = try? JSONDecoder().decode(SignalWeights.self, from: signalWeightsData)
            else { return .default }
            return decoded
        }
        set { signalWeightsData = try? JSONEncoder().encode(newValue) }
    }
}

/// A responsibility or identity the user carries: Husband, Manager, Friend.
@Model
final class Role {
    var id: UUID = UUID()
    var name: String = ""
    var detail: String = ""
    var symbolName: String = "person"
    var colorTokenRaw: String = PaletteToken.blue.rawValue
    var sortOrder: Int = 0
    var isArchived: Bool = false

    /// Shown as a spoke on the Personal Wheel.
    var isOnWheel: Bool = true
    /// Relative share of attention the user intends to give this. Weights are
    /// normalised, so they need not add up to anything in particular.
    var intendedWeight: Double = 1
    var createdAt: Date = Date()

    @Relationship(deleteRule: .nullify) var projects: [Project] = []
    @Relationship(deleteRule: .nullify) var goals: [Goal] = []
    @Relationship(deleteRule: .nullify) var tasks: [TaskItem] = []

    init(
        name: String,
        symbolName: String = "person",
        colorToken: PaletteToken = .blue,
        intendedWeight: Double = 1,
        sortOrder: Int = 0
    ) {
        self.name = name
        self.symbolName = symbolName
        self.colorTokenRaw = colorToken.rawValue
        self.intendedWeight = intendedWeight
        self.sortOrder = sortOrder
    }

    var colorToken: PaletteToken {
        get { PaletteToken(rawValue: colorTokenRaw) ?? .blue }
        set { colorTokenRaw = newValue.rawValue }
    }
}

/// An area of life the user wants to develop: Physical, Financial, Creative.
@Model
final class LifeArea {
    var id: UUID = UUID()
    var name: String = ""
    var detail: String = ""
    var symbolName: String = "circle.hexagongrid"
    var colorTokenRaw: String = PaletteToken.sage.rawValue
    var sortOrder: Int = 0
    var isArchived: Bool = false
    var isOnWheel: Bool = true
    var intendedWeight: Double = 1
    var createdAt: Date = Date()

    @Relationship(deleteRule: .nullify) var projects: [Project] = []
    @Relationship(deleteRule: .nullify) var goals: [Goal] = []
    @Relationship(deleteRule: .nullify) var tasks: [TaskItem] = []

    init(
        name: String,
        symbolName: String = "circle.hexagongrid",
        colorToken: PaletteToken = .sage,
        intendedWeight: Double = 1,
        sortOrder: Int = 0
    ) {
        self.name = name
        self.symbolName = symbolName
        self.colorTokenRaw = colorToken.rawValue
        self.intendedWeight = intendedWeight
        self.sortOrder = sortOrder
    }

    var colorToken: PaletteToken {
        get { PaletteToken(rawValue: colorTokenRaw) ?? .sage }
        set { colorTokenRaw = newValue.rawValue }
    }
}

@Model
final class Tag {
    var id: UUID = UUID()
    var name: String = ""
    var colorTokenRaw: String = PaletteToken.slate.rawValue
    var createdAt: Date = Date()

    @Relationship(deleteRule: .nullify) var tasks: [TaskItem] = []

    init(name: String, colorToken: PaletteToken = .slate) {
        self.name = name
        self.colorTokenRaw = colorToken.rawValue
    }

    var colorToken: PaletteToken {
        get { PaletteToken(rawValue: colorTokenRaw) ?? .slate }
        set { colorTokenRaw = newValue.rawValue }
    }
}
