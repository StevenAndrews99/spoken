# Roadmap and status

## Where this stands

**The `SpokenKit` domain layer is compiled and tested.** 89 tests pass against
Swift 6.0.3. That covers the Signal Engine, Today's Signal selection, momentum,
experience and levels, streaks, the signal ratio, the Personal Wheel, capacity
arithmetic, money and recurrence.

**The app target has never been compiled.** It was written on Linux, where
SwiftUI, SwiftData and EventKit do not exist. Every one of its 62 source files
passes `swiftc -parse`, so there are no syntax errors, and the project file is
structurally validated — but *type* errors are still likely on the first real
build. Expect an hour or two of ordinary compiler fixes in Xcode. Nothing about
the architecture depends on that shaking out a particular way.

First run on macOS:

```bash
open Spoken.xcodeproj      # Xcode 16 or later, iOS 17 deployment target
swift test --package-path SpokenKit
Tools/validate-pbxproj.py
Tools/check-swift-syntax.sh
```

## Build stages

| Stage | Scope | Status |
| --- | --- | --- |
| 1 | Architecture, models, sample data, design system, navigation | Done |
| 2 | Home, Inbox, Tasks, Roles, Life Areas, Projects, Goals | Done |
| 3 | Signal Engine, Today's Signal, momentum, relationships | Done |
| 4 | Daily planning, weekly planning, weekly review | Done |
| 5 | Purchase lists, cost calculations, project financials | Done |
| 6 | Calendar, time blocking, notifications | Done |
| 7 | Progress, Personal Wheel, gamification, XP, achievements | Done |
| 8 | Persistence, sync architecture, settings, search, polish, testing, accessibility | Partial |
| 9 | Production-quality beta | Not started |

## MVP checklist

Built:

- [x] Onboarding, skippable at every step
- [x] Roles and life areas, with intended attention weights
- [x] Projects with dashboards, momentum, milestones, KPIs and costs
- [x] Goals with a "why", measured against numbers, KPIs, milestones or tasks
- [x] Tasks with dependencies, recurrence, subtasks and progressive disclosure
- [x] Universal capture and an inbox that turns captures into anything
- [x] Signal scores, with the engine's working shown and overridable
- [x] Today's Signal, sized against the hours actually free
- [x] Noise Filter
- [x] Daily planning, weekly planning, weekly review
- [x] KPI tracking with measurement history and sparklines
- [x] Purchase lists, project carts, general list, aggregate costs
- [x] Calendar viewing, time blocking, conflict warnings
- [x] Local notifications, off by default apart from planning prompts
- [x] Progress analytics, Signal Ratio, Personal Wheel
- [x] XP, levels, achievements, rest-protecting streaks
- [x] Local persistence, dark mode, global search

Remaining before a beta:

- [ ] Build and fix type errors in Xcode *(the one blocking item)*
- [ ] Real app icon; replace the placeholder bundle identifier
- [ ] Enable CloudKit sync (schema is already compatible)
- [ ] UI tests for capture, complete, plan and review
- [ ] A VoiceOver pass on the wheel and the day grid on a real device
- [ ] Localisation extraction — strings are inline today
- [ ] Undo for destructive actions
- [ ] An `xcodebuild` CI job on macOS

## Deliberately deferred

Per the brief, none of these block the MVP: direct Google Calendar APIs, any AI
feature, a cross-platform backend, social or team features, price scraping,
widgets, Live Activities, App Intents and Siri, a Mac app.

The seams for them are in place. Widgets and App Intents need `TaskService` and
`SignalService`, both of which already work without a view. A smarter scorer
implements `SignalScoring`. A different backend replaces the SwiftData
repositories without touching `SpokenKit`.

## Known gaps worth naming

- **Sample data is development-only.** `SampleData.seed` is called from
  previews. It must never run against a real user's store.
- **The signal cache refreshes at launch and at day rollover.** A device left
  open across midnight re-derives on the next foreground, which is correct but
  means scores can be a few hours stale in a session that never backgrounds.
- **Momentum reads the activity trail on every project dashboard open.** Fine
  for one person's data; if a project ever accumulates tens of thousands of
  records, that fetch wants a date-bounded index.
- **Search matches in memory** across eight entity types. Correct and fast for a
  single user; it would need `#Predicate`-backed queries at a much larger scale.
- **Strings are inline rather than localised.** `SWIFT_EMIT_LOC_STRINGS` is on,
  so extraction is mechanical when it is wanted.
