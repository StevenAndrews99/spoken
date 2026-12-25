# Roadmap and status

## Where this stands

The product is now a **React Native + Expo app** (`mobile/`), which runs in
Expo Go on a phone. The original SwiftUI implementation stays in the repository
as reference.

**The Expo app is verified end to end on CI-style checks.** `npm run verify`
typechecks every file, runs 111 tests, and produces a real Metro bundle — the
same build Expo Go loads. What it cannot check is how it *looks and feels* on a
device; that part needs your phone.

Test coverage breaks down as:

| Area | Tests | What is actually exercised |
| --- | --- | --- |
| Domain | 90 | The Signal Engine, Today's Signal, momentum, XP, streaks, signal ratio, the wheel, capacity, money, recurrence |
| Database | 7 | The real schema and its delete rules, against SQLite |
| Services | 14 | Task completion end to end, plus sample-data seeding |

```bash
cd mobile
npm install
npx expo start     # then scan the QR code with your iPhone camera
npm run verify     # typecheck + tests + bundle
```

The project targets **Expo SDK 54**, which is what the App Store build of Expo
Go supports. Newer SDKs exist on npm but their Expo Go clients have not shipped;
`docs/RUNNING.md` explains how to check and how to move SDK safely.

## What is built

- [x] Onboarding, skippable at every step, with an option to explore with sample data
- [x] Roles and life areas with intended attention weights
- [x] Projects with dashboards, momentum, milestones, KPIs and costs
- [x] Goals with a "why", measured against numbers, KPIs or tasks
- [x] Tasks with dependencies, recurrence, subtasks and progressive disclosure
- [x] Universal capture and an inbox that turns captures into anything
- [x] Signal scores, with the engine's working shown and overridable
- [x] Today's Signal, sized against the hours actually free
- [x] The Noise Filter
- [x] Daily planning, guided weekly planning, weekly review
- [x] Purchase and subscription costs, per project and in aggregate
- [x] Progress analytics, Signal Ratio, the Personal Wheel
- [x] XP, levels, achievements, rest-protecting streaks
- [x] Local SQLite persistence, dark mode

## What is not built yet

The next things worth doing, roughly in order:

- [ ] **Calendar** — `expo-calendar` is installed but not yet wired in. The
      capacity arithmetic already accepts external busy blocks; it currently
      receives an empty list, so free time is estimated from working hours
      alone.
- [ ] **Notifications** — `expo-notifications` is installed but no reminders are
      scheduled yet. Note that Expo Go supports local notifications only.
- [ ] **Focus sessions** — the schema and XP award exist; the timer screen does not.
- [ ] **Time blocking UI** — `time_blocks` is in the schema and read by the
      capacity planner, but nothing creates one yet.
- [ ] Editing projects, goals, roles, areas and purchases in the app (they can
      be created, and sample data covers them, but there are no edit forms).
- [ ] Global search across entities.
- [ ] Tuning the signal weights from Settings.
- [ ] Undo for destructive actions.
- [ ] A real app icon and a non-placeholder bundle identifier.

## Deliberately deferred

Per the original brief, none of these block a usable app: AI features, a
cross-platform backend, social or team features, price scraping, widgets, Live
Activities, App Intents and Siri, a Mac app.

The seams are in place. A smarter scorer implements the same interface a
`SignalEngine` does. A server-backed store replaces the repositories without
touching `src/domain`.

## Known gaps worth naming

- **Sample data is additive.** It is added alongside whatever is already there,
  never instead of it, and it is never seeded automatically.
- **The signal cache refreshes at launch.** Scores depend on the date, so the
  app re-derives them on start. A session left open across midnight will hold
  slightly stale scores until it is reopened.
- **Reads are unmemoised.** Screens reload their whole query on focus. That is
  fast for one person's data and much easier to reason about than a cache; it
  would need revisiting at a far larger scale.
- **Strings are inline rather than localised.**
- **No component tests.** Domain, database and service logic are covered; the
  screens are checked by typecheck and the bundle only.

## The native SwiftUI implementation

`Spoken/`, `SpokenKit/` and `Spoken.xcodeproj` remain in the repository. The
Swift domain layer is where the engines were designed and tested first, and its
89 tests are the specification the TypeScript port was verified against — every
one of them was carried over and passes.

The SwiftUI app itself was never compiled; it was written on Linux, where the
Apple frameworks do not exist. It passes `swiftc -parse` and its project file is
structurally validated, but expect type errors on a first Xcode build. Treat it
as a reference design rather than a working app.
