import Foundation
import SwiftData
import SpokenKit

/// A realistic person's data, so every screen can be judged with something in
/// it rather than as an empty shell.
///
/// Used by SwiftUI previews and by the "load sample data" option in Settings
/// during development. Never seeded into a real user's store.
@MainActor
enum SampleData {

    static func seed(into context: ModelContext) {
        let calendar = Calendar.current
        let now = Date()
        func day(_ offset: Int) -> Date {
            calendar.date(byAdding: .day, value: offset, to: now) ?? now
        }
        func at(_ dayOffset: Int, hour: Int, minute: Int = 0) -> Date {
            let base = calendar.startOfDay(for: day(dayOffset))
            return calendar.date(bySettingHour: hour, minute: minute, second: 0, of: base) ?? base
        }

        // MARK: Profile

        let profile = UserProfile(displayName: "Steven")
        profile.hasCompletedOnboarding = true
        context.insert(profile)

        // MARK: Roles

        let husband = Role(name: "Husband", symbolName: "heart", colorToken: .rose, intendedWeight: 25, sortOrder: 0)
        let entrepreneur = Role(name: "Entrepreneur", symbolName: "lightbulb", colorToken: .peach, intendedWeight: 30, sortOrder: 1)
        let professional = Role(name: "Professional", symbolName: "briefcase", colorToken: .blue, intendedWeight: 20, sortOrder: 2)
        let friend = Role(name: "Friend", symbolName: "person.2", colorToken: .mint, intendedWeight: 10, sortOrder: 3)
        let roles = [husband, entrepreneur, professional, friend]
        roles.forEach(context.insert)

        // MARK: Life areas

        let physical = LifeArea(name: "Physical", symbolName: "figure.run", colorToken: .sage, intendedWeight: 15, sortOrder: 0)
        let mental = LifeArea(name: "Mental", symbolName: "brain", colorToken: .lavender, intendedWeight: 10, sortOrder: 1)
        let spiritual = LifeArea(name: "Spiritual", symbolName: "sparkles", colorToken: .yellow, intendedWeight: 5, sortOrder: 2)
        let social = LifeArea(name: "Social", symbolName: "bubble.left.and.bubble.right", colorToken: .mint, intendedWeight: 5, sortOrder: 3)
        let educational = LifeArea(name: "Educational", symbolName: "book", colorToken: .clay, intendedWeight: 10, sortOrder: 4)
        let financial = LifeArea(name: "Financial", symbolName: "dollarsign.circle", colorToken: .sand, intendedWeight: 10, sortOrder: 5)
        let areas = [physical, mental, spiritual, social, educational, financial]
        areas.forEach(context.insert)
        // Only a handful of spokes on the wheel; the rest are still tracked.
        [spiritual, social].forEach { $0.isOnWheel = false }

        // MARK: Projects

        let nexus = Project(
            name: "N3XUS",
            detail: "Home network and NAS installation service.",
            symbolName: "network",
            colorToken: .blue,
            status: .active,
            priority: .critical,
            targetDate: day(45)
        )
        nexus.roles = [entrepreneur]
        nexus.areas = [financial, educational]

        let honeyDue = Project(
            name: "HoneyDue",
            detail: "A shared to-do app for couples.",
            symbolName: "app.badge",
            colorToken: .peach,
            status: .active,
            priority: .high,
            targetDate: day(60)
        )
        honeyDue.roles = [entrepreneur]
        honeyDue.areas = [educational]

        let music = Project(
            name: "Music Production",
            detail: "Finish and release the first EP.",
            symbolName: "music.note",
            colorToken: .lavender,
            status: .active,
            priority: .normal,
            targetDate: day(120)
        )
        music.roles = [entrepreneur]
        music.areas = [mental]

        let anniversary = Project(
            name: "Anniversary Trip",
            detail: "Three nights away, somewhere quiet.",
            symbolName: "airplane",
            colorToken: .rose,
            status: .active,
            priority: .high,
            targetDate: day(21)
        )
        anniversary.roles = [husband]
        anniversary.areas = [social]

        let projects = [nexus, honeyDue, music, anniversary]
        projects.forEach(context.insert)

        // MARK: Goals

        let launchGoal = Goal(
            title: "Release HoneyDue to the App Store",
            detail: "A real, shipped 1.0 that people outside the house use.",
            motivation: "I've started four apps and shipped none. This one goes out.",
            kind: .completion,
            priority: .critical,
            targetDate: day(60)
        )
        launchGoal.projects = [honeyDue]
        launchGoal.roles = [entrepreneur]
        launchGoal.areas = [educational]

        let revenueGoal = Goal(
            title: "Reach ten N3XUS customers",
            detail: "Ten paid installations.",
            motivation: "Proof this is a business and not a hobby.",
            kind: .target,
            priority: .critical,
            targetDate: day(90),
            targetValue: 10,
            unit: "customers"
        )
        revenueGoal.currentValue = 3
        revenueGoal.projects = [nexus]
        revenueGoal.roles = [entrepreneur]
        revenueGoal.areas = [financial]

        let fitnessGoal = Goal(
            title: "Train four times a week",
            detail: "Any four sessions. Consistency over intensity.",
            motivation: "I think more clearly on the weeks I move.",
            kind: .frequency,
            priority: .high,
            targetValue: 4,
            unit: "sessions"
        )
        fitnessGoal.currentValue = 2
        fitnessGoal.areas = [physical]

        let goals = [launchGoal, revenueGoal, fitnessGoal]
        goals.forEach(context.insert)

        // MARK: KPIs

        let leads = KPI(name: "Leads generated", unit: "leads", targetValue: 40, startValue: 0, sortOrder: 0)
        let customers = KPI(name: "Customers acquired", unit: "customers", targetValue: 10, startValue: 0, sortOrder: 1)
        let mrr = KPI(name: "Monthly recurring revenue", unit: "USD", targetValue: 2500, startValue: 0, cadence: .monthly, sortOrder: 2)
        [leads, customers, mrr].forEach {
            $0.project = nexus
            context.insert($0)
        }
        customers.goal = revenueGoal

        let features = KPI(name: "Features complete", unit: "features", targetValue: 18, startValue: 0, sortOrder: 0)
        let bugs = KPI(name: "Bugs remaining", unit: "bugs", targetValue: 0, startValue: 24, direction: .decrease, sortOrder: 1)
        let testers = KPI(name: "TestFlight users", unit: "testers", targetValue: 50, startValue: 0, sortOrder: 2)
        [features, bugs, testers].forEach {
            $0.project = honeyDue
            context.insert($0)
        }

        addMeasurements(to: leads, values: [4, 9, 14, 19], from: day(-24), context: context)
        addMeasurements(to: customers, values: [0, 1, 2, 3], from: day(-24), context: context)
        addMeasurements(to: mrr, values: [0, 240, 480, 720], from: day(-24), context: context)
        addMeasurements(to: features, values: [3, 6, 9, 11], from: day(-24), context: context)
        addMeasurements(to: bugs, values: [24, 21, 17, 14], from: day(-24), context: context)
        addMeasurements(to: testers, values: [0, 0, 6, 11], from: day(-24), context: context)

        // MARK: Milestones

        let mvp = Milestone(title: "MVP feature-complete", targetDate: day(14), importance: .critical)
        mvp.project = honeyDue
        let beta = Milestone(title: "TestFlight beta out", targetDate: day(30), importance: .high)
        beta.project = honeyDue
        let firstFive = Milestone(title: "First five installations", targetDate: day(30), importance: .high)
        firstFive.project = nexus
        [mvp, beta, firstFive].forEach(context.insert)

        // MARK: Tasks

        let auth = task(
            "Complete the authentication flow",
            project: honeyDue, goal: launchGoal, importance: .critical,
            due: day(2), minutes: 90, context: context
        )
        auth.scheduledStart = at(0, hour: 19)
        auth.scheduledEnd = at(0, hour: 20, minute: 30)

        let screenshots = task(
            "Take App Store screenshots",
            project: honeyDue, goal: launchGoal, importance: .normal,
            due: day(25), minutes: 60, context: context
        )
        let publish = task(
            "Submit for App Store review",
            project: honeyDue, goal: launchGoal, importance: .critical,
            due: day(28), minutes: 45, context: context
        )
        // Cannot submit before the screenshots exist.
        publish.blockedBy = [screenshots]

        _ = task(
            "Finish the onboarding screens",
            project: honeyDue, goal: launchGoal, importance: .high,
            due: day(6), minutes: 120, context: context
        )
        _ = task(
            "Add task editing",
            project: honeyDue, goal: launchGoal, importance: .high,
            due: day(9), minutes: 90, context: context
        )
        _ = task(
            "Prepare the TestFlight build",
            project: honeyDue, goal: launchGoal, importance: .high,
            due: day(12), minutes: 60, context: context
        )

        let pricing = task(
            "Finalise N3XUS installation pricing",
            project: nexus, goal: revenueGoal, importance: .critical,
            due: day(1), minutes: 60, context: context
        )
        pricing.othersAreWaiting = true

        _ = task(
            "Write the installation checklist",
            project: nexus, importance: .high, due: day(5), minutes: 45, context: context
        )
        _ = task(
            "Build the customer demo",
            project: nexus, goal: revenueGoal, importance: .high, due: day(8), minutes: 150, context: context
        )
        let monitoring = task(
            "Prototype NAS monitoring",
            project: nexus, importance: .normal, due: day(30), minutes: 180, context: context
        )
        monitoring.postponementCount = 4
        monitoring.lastPostponedAt = day(-3)

        let dinner = task(
            "Book the anniversary dinner",
            project: anniversary, importance: .high, due: day(3), minutes: 15, context: context
        )
        dinner.roles = [husband]
        dinner.areas = [social]

        _ = task(
            "Compare hotels", project: anniversary, importance: .normal, due: day(7), minutes: 45, context: context
        )

        let mixdown = task(
            "Mix down track three", project: music, importance: .normal, due: nil, minutes: 120, context: context
        )
        mixdown.areas = [mental]

        // A few things that are honestly low-signal, so the Noise Filter has
        // something real to work with.
        let inboxTidy = task("Tidy up the desktop folders", importance: .low, minutes: 20, context: context)
        inboxTidy.status = .active
        let newsletter = task("Read the design newsletter backlog", importance: .low, minutes: 30, context: context)
        newsletter.status = .active
        let someday = task("Learn to sail", importance: .low, minutes: nil, context: context)
        someday.isSomeday = true

        // MARK: Inbox

        ["Call the electrician about the panel",
         "Idea: a weekly digest email for N3XUS customers",
         "Ask Dad about the old guitar"].forEach {
            context.insert(CaptureItem(text: $0))
        }

        // MARK: Habits

        let training = Habit(title: "Train", symbolName: "figure.run", colorToken: .sage, targetPerPeriod: 4)
        training.area = physical
        training.goal = fitnessGoal
        context.insert(training)
        for offset in [-1, -3, -5, -8, -10] {
            let completion = HabitCompletion(completedAt: day(offset))
            completion.habit = training
            training.completions.append(completion)
        }

        // MARK: Purchases

        let generalList = PurchaseList(name: "General", symbolName: "cart", colorToken: .peach, isGeneral: true)
        context.insert(generalList)

        purchase("Focusrite Scarlett 2i2", 199, .planned, .needed, "Sweetwater", music, context)
        purchase("Studio monitors", 499, .planned, .needed, "Sweetwater", music, context)
        purchase("Plugin bundle", 249, .saved, .nice, "Plugin Boutique", music, context)
        purchase("Condenser microphone", 299, .idea, .wanted, "B&H", music, context)
        purchase("MIDI controller", 179, .idea, .wanted, "Sweetwater", music, context)
        purchase("Cable tester", 89, .readyToBuy, .needed, "Amazon", nexus, context)
        purchase("Label printer", 129, .purchased, .needed, "Amazon", nexus, context)

        let coffee = PurchaseItem(name: "Espresso grinder", unitPrice: 249, status: .idea, necessity: .wanted, vendor: "Amazon")
        coffee.list = generalList
        context.insert(coffee)

        let hosting = RecurringCostItem(name: "App Store developer program", amount: 99, cadence: .annual)
        hosting.project = honeyDue
        let backend = RecurringCostItem(name: "Backend hosting", amount: 24, cadence: .monthly)
        backend.project = honeyDue
        let daw = RecurringCostItem(name: "DAW subscription", amount: Decimal(string: "19.99") ?? 20, cadence: .monthly)
        daw.project = music
        [hosting, backend, daw].forEach(context.insert)

        // MARK: Activity history

        // Two weeks of history so momentum, the wheel and the ratio all have
        // something truthful to show.
        seedHistory(
            context: context,
            projects: [nexus, honeyDue, music, anniversary],
            spokes: [entrepreneur.id, professional.id, husband.id, physical.id, educational.id, financial.id, mental.id],
            day: day
        )

        let gamification = GamificationProfile()
        gamification.totalExperience = 1_180
        gamification.currentStreak = 4
        gamification.bestStreak = 11
        context.insert(gamification)

        NotificationService.seedPreferences(in: context)

        // Score everything so lists open already ordered.
        let signal = SignalService()
        signal.refreshAll(in: context)
        MomentumService(context: context).refreshAll()

        try? context.save()
    }

    // MARK: - Helpers

    @discardableResult
    private static func task(
        _ title: String,
        project: Project? = nil,
        goal: Goal? = nil,
        importance: Priority = .normal,
        due: Date? = nil,
        minutes: Int? = nil,
        context: ModelContext
    ) -> TaskItem {
        let task = TaskItem(
            title: title,
            status: .active,
            importance: importance,
            dueDate: due,
            estimatedDuration: minutes.map { TimeInterval($0 * 60) }
        )
        task.project = project
        task.goal = goal
        if let project {
            task.roles = project.roles
            task.areas = project.areas
        }
        context.insert(task)
        return task
    }

    private static func purchase(
        _ name: String,
        _ price: Decimal,
        _ status: PurchaseStatus,
        _ necessity: PurchaseNecessity,
        _ vendor: String,
        _ project: Project,
        _ context: ModelContext
    ) {
        let item = PurchaseItem(
            name: name,
            unitPrice: price,
            status: status,
            necessity: necessity,
            vendor: vendor
        )
        item.project = project
        context.insert(item)
    }

    private static func addMeasurements(
        to kpi: KPI,
        values: [Double],
        from start: Date,
        context: ModelContext
    ) {
        let calendar = Calendar.current
        for (index, value) in values.enumerated() {
            let date = calendar.date(byAdding: .day, value: index * 7, to: start) ?? start
            let measurement = KPIMeasurement(value: value, recordedAt: date)
            measurement.kpi = kpi
            kpi.measurements.append(measurement)
            context.insert(measurement)
        }
    }

    private static func seedHistory(
        context: ModelContext,
        projects: [Project],
        spokes: [UUID],
        day: (Int) -> Date
    ) {
        let log = ActivityLog(context: context)
        let titles = [
            "Wrote the pricing page", "Fixed the sync bug", "Called two leads",
            "Recorded a guitar take", "Reviewed the install checklist",
            "Cleared the inbox", "Drafted the launch email", "Ran the demo"
        ]

        for offset in 1...14 {
            // Roughly two or three things a day, skewed toward meaningful work.
            let count = offset % 4 == 0 ? 1 : 3
            for index in 0..<count {
                let project = projects[(offset + index) % projects.count]
                let score = [82.0, 64.0, 71.0, 28.0, 55.0][(offset + index) % 5]
                log.record(
                    .taskCompleted,
                    title: titles[(offset + index) % titles.count],
                    at: day(-offset),
                    duration: TimeInterval([45, 60, 90, 25][(offset + index) % 4] * 60),
                    signalScore: score,
                    signalBand: SignalBand.band(forScore: score),
                    experience: Int(score / 4),
                    project: project,
                    spokeIDs: [spokes[(offset + index) % spokes.count]]
                )
            }

            if offset == 6 {
                log.record(
                    .intentionalTimeLogged,
                    title: "Day with family",
                    at: day(-offset),
                    duration: 6 * 3600,
                    isIntentionalTime: true,
                    spokeIDs: [spokes[2]]
                )
            }
        }

        log.record(
            .milestoneReached,
            title: "First paying customer",
            at: day(-9),
            experience: 160,
            priority: .high,
            project: projects[0]
        )
    }
}
