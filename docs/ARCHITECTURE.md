# Spoken — Architecture

**Status:** Stages 1–7 built, Stage 8 partially. See [ROADMAP.md](ROADMAP.md).

The north star for every decision below: *help someone spend more of their
finite time on what genuinely matters, and make that progress visible.*

---

## 1. Name

**Spoken** (working title; the repository is already named this).

It earns the name twice. The Personal Wheel is built from **spokes** — the roles
and life areas radiating from a person's centre. And the product's argument is
that your calendar and your finished work *speak* about your priorities more
honestly than your intentions do. The tagline that follows: *your time, spoken
for.*

The bundle identifier is a placeholder — `com.example.spoken` — and needs
changing before any TestFlight build.

## 2. Xcode project

```
Spoken.xcodeproj          One app target, iOS 17+, Swift 6 language mode
├── Spoken/               File-system-synchronized group (Xcode 16)
└── SpokenKit/            Local Swift package, linked as a product
```

Two decisions worth stating:

**File-system-synchronized groups.** The whole `Spoken/` folder is referenced
once. Adding a file never touches `project.pbxproj`, which removes the single
most common source of merge conflicts on an iOS team and means the folder
structure on disk *is* the project structure.

**A local package for the domain layer.** `SpokenKit` depends on Foundation and
nothing else — no SwiftUI, no SwiftData, no UIKit. That makes the logic which
decides what matters compile and run anywhere, including Linux CI, and it forces
a real boundary: if scoring ever reaches for a `ModelContext`, it stops
building. It is also what let the Signal, Momentum, gamification and money
engines be developed under test before any UI existed.

Verification tooling lives in `Tools/`:

| Script | What it checks |
| --- | --- |
| `validate-pbxproj.py` | Parses `project.pbxproj`, catching unbalanced delimiters, objects with no `isa`, references to undefined objects, and orphans |
| `check-swift-syntax.sh` | Parse-checks every app source file; works on any platform even though the app target only compiles on macOS |

## 3. Module structure

```
SpokenKit/Sources/SpokenKit/
  Core/          Priority, Clock, scoring maths
  Signal/        SignalEngine, bands, weights, Today's Signal selection
  Momentum/      MomentumEngine
  Gamification/  Experience, levels, streaks
  Analytics/     SignalRatio, PersonalWheel
  Planning/      Capacity arithmetic
  Purchasing/    Money, purchase status, financial roll-ups
  Recurrence/    Repeat rules

Spoken/
  App/           Entry point, AppModel, RootView, tabs
  Core/
    DesignSystem/  Palette, Theme
    Models/        SwiftData entities
    Persistence/   Container, bootstrap, sample data
    Services/      Model to engine translation, and orchestration
    Support/       Formatting, date arithmetic
  Components/    Reusable views
  Features/      One folder per screen area
  Resources/     Asset catalog
```

## 4. Core models

Thirty-one SwiftData entities, grouped:

| Group | Entities |
| --- | --- |
| Identity | `UserProfile`, `Role`, `LifeArea`, `Tag` |
| Work | `Project`, `Goal`, `Milestone`, `KPI`, `KPIMeasurement` |
| Action | `TaskItem`, `Subtask`, `Habit`, `HabitCompletion` |
| Capture | `CaptureItem`, `Note`, `Resource` |
| Money | `PurchaseList`, `PurchaseItem`, `RecurringCostItem` |
| Planning | `DailyPlan`, `DailyPlanEntry`, `WeeklyPlan`, `WeeklyPlanEntry`, `WeeklyReview`, `ReviewAnswer` |
| Time | `TimeBlock`, `FocusSession` |
| History | `ActivityRecord`, `GamificationProfile`, `Achievement`, `NotificationPreference` |

Naming: the task entity is `TaskItem`, not `Task`, so it never collides with
Swift Concurrency's `Task` — a clash that would need disambiguating on every
line of async code in the app.

Four decisions shaped the schema:

**Capture is its own entity.** A `CaptureItem` has one required field: its text.
Forcing "call the electrician" into a task shape — with a project, a date, a
priority — before it can be written down is exactly what makes inboxes stop
getting used. Classification happens later, and turns a capture into a task,
project, goal, purchase or note.

**History is append-only and denormalised.** `ActivityRecord` stores the title,
project name, colour and *the signal score at the time*, and references other
entities by plain `UUID` rather than by relationship. Deleting a project must
not rewrite the record of what someone actually did, and a review read six
months later should show what they saw. Momentum, the wheel, the signal ratio
and the weekly review all derive from this trail rather than from mutable
counters.

**Money is `Decimal` everywhere.** Binary floating point produces rounding
errors on currency that users notice and do not forgive.

**Scores are cached, not computed in views.** `TaskItem.signalScore` and
`Project.momentumScore` are written by services on edit and at day rollover.
Computing them in a SwiftUI `body` would re-run on every redraw and make list
ordering shift under the user's finger.

## 5. Relationships

```
Role ─┬─ Project ─┬─ TaskItem ─┬─ Subtask
      │           │            ├─ TimeBlock
LifeArea ─┘       │            └─ blockedBy <-> unlocks (self-referential)
                  ├─ Goal ─┬─ KPI ── KPIMeasurement
                  │        └─ Milestone
                  ├─ PurchaseItem
                  ├─ RecurringCostItem
                  ├─ Note
                  └─ Resource
```

A task can carry a project, a goal, several roles, several life areas and tags
at once — so finishing one piece of work can move several dimensions of a life
forward, which is the entire premise.

**Delete rules encode a product judgement.** Deleting a project *nullifies* its
tasks and purchases: they survive, unassigned. Losing a project must never
silently destroy work someone still wants. Only genuinely-owned children —
milestones, KPIs, notes, resources, recurring costs — cascade.

**Dependencies refuse cycles.** `TaskService.addDependency` walks the
prerequisite graph before linking. Two tasks each waiting on the other would
leave both permanently blocked and unreachable, and the UI surfaces the refusal
rather than failing quietly.

## 6. Signal Score

A deterministic, explainable 0–100 score. No model, no network, no opacity.

Seven weighted factors:

| Factor | Weight | Source |
| --- | --- | --- |
| Strategic alignment | 0.28 | Priority of the project and goal it serves |
| Importance | 0.26 | How consequential the outcome is |
| Urgency | 0.18 | Deadline proximity, decayed on a 6-day half-life |
| Leverage | 0.11 | How many other tasks it unblocks |
| Dependency | 0.06 | Whether a person is waiting |
| Effort | 0.04 | A gentle nudge toward what fits the time available |
| Staleness | 0.07 | How often it has been pushed |

Bands: **Critical** at 80 and above, **High** 62, **Signal** 42, **Low** 25,
**Noise** below that. **Someday** is a state, not a score.

Four rules do the real work:

1. **Urgency is scaled by importance.** `effective = raw × (0.4 + 0.6 ×
   importance)`. A trivial task due today keeps only 40% of its urgency. This
   single line is what stops the app becoming a deadline treadmill, and it is
   covered by a test named after the requirement.
2. **Blocked work is damped, not hidden** (×0.4). It still matters; it just is
   not actionable yet.
3. **Unlinked work sits at a neutral baseline** (0.35 alignment). Plenty of
   legitimate tasks never belong to a project, and punishing them would teach
   people to file busywork.
4. **The user's override always wins**, and the score is clamped into the band
   they chose so ordering within that band still comes from the calculation.

Every score keeps its per-factor contributions, so `TaskDetailView` can show
exactly why something scored as it did. A score nobody can interrogate is a
score nobody will trust.

Weights live in a `SignalWeights` value, persisted per user and editable in
Settings. That is the seam a future personalised or model-driven scorer plugs
into: implement `SignalScoring` and nothing else changes.

**Today's Signal** is a separate concern. `TodaysSignalSelector` takes scored
candidates and picks three to five, discounting repeat picks from the same
project so one hot project cannot fill the list, and stopping once the hours
actually free are used up. Work already due today is exempt from that cap —
hiding a commitment does not make it go away.

## 7. Project Momentum

Momentum measures *progress*, not activity.

Events on a project carry energy: a completed task contributes
`0.2 + 0.8 × (score/100)^1.5`, a milestone `3.0 + 3.0 × importance`, KPI
movement `4.0 × delta`. Each decays on a 7-day half-life, and the total is
compressed through `raw / (raw + 6)` before scaling to 0–100.

The compression is the point: fifteen trivial completions come to roughly 4.0
energy, while one ordinary milestone is 4.5. Clearing a pile of chores cannot
out-score finishing something real. There is a test for exactly that.

States derive from the score *and* the trend against the previous window:
**Accelerating** (rising and substantial), **Moving**, **Steady**, **Stalling**
(low or falling sharply), **Dormant** (untouched for a full window).

Dormancy is decided by silence, not by size. A project worked on three days ago
is stalling at worst — an early version called it dormant because the score was
low, which was wrong and is now a regression test.

## 8. Gamification

`XP = base × signal weight × difficulty × goal importance × completion factor`

- Signal weight ranges 0.3–2.0, so high-signal work pays several times what
  noise does.
- Milestones, goals, and completed planning and review sessions have their own
  awards.
- **Nothing pays out for creating anything.** An app that rewards capture
  teaches people to manufacture busywork.

Levels follow `50·l·(l+1)` — 100, 300, 600, 1000, 1500 — quick early wins, then
a curve that still means something a year in.

**Streaks protect rest.** A day counts when meaningful work was completed. A day
deliberately set aside for rest *preserves* the run without extending it: the
number stays honest, and taking Sunday off never costs someone their streak.
Intentional time is likewise excluded from the Signal Ratio entirely — it is
neither signal nor noise, and a restful week must not read as a failed one.

## 9. Navigation

**Today · Plan · Projects · Progress · More**

Chosen over the alternative Today/Calendar/Projects/Progress/Inbox layout after
walking both through real use:

- Capture has to be instant from anywhere, which a floating button does better
  than a tab. Once capture is solved, the Inbox is somewhere you *process* now
  and then — that belongs with the other planning rituals, not in permanent
  residence on the tab bar.
- A full calendar tab is a lot of ground for something most people glance at.
  Time blocking is an act of planning, so it lives inside Plan, and Today
  carries the glance.

That frees a slot for Progress, which is where the product's whole argument —
activity is not the same thing as progress — actually gets made.

Purchases, roles, life areas, routines, search and settings live under More.

## 10. Design system

Tokens in `Theme`: a 4pt spacing scale, four radii, semantic typography built on
`Font.TextStyle` so Dynamic Type works everywhere without per-view handling, one
soft shadow, and four short animations.

Colours are **tokens**, never raw hex at the point of use. Each of the ten
palette entries defines its light and dark value together, because a colour with
only one definition is how dark mode breaks. A stored `Project` keeps its
identity across a redesign.

Signal band colours carry a judgement: **noise is neutral grey, never red.** It
is a statement about timing, not worth, and styling it as an error would curdle
the whole idea.

Components: `SignalBadge`, `MomentumIndicator`, `ProgressRing`, `ProgressBar`,
`Chip`, `Card`, `TaskRow`, `GoalCard`, `PurchaseRow`, `KPIWidget`,
`KPISparkline`, `EmptyStateView`, `SectionHeader`, `StatTile`,
`QuickCaptureButton`, `WheelChart`, `WheelLegend`, `MascotView`.

**The Personal Wheel** is the signature visualisation. Each spoke's *angular
width* is the share of attention the user said they wanted; its *length* is how
much of that intention the week actually delivered. Every wedge reaching the
dashed reference ring means a week that matched its intentions. It makes no
claim that the spokes should be equal — only that the shape should match the one
the user chose.

**The mascot** is a firefly: a small light, drawn in SwiftUI rather than shipped
as art, so it inherits the palette and costs nothing in the bundle. It speaks at
most once per screen and stays silent on an ordinary day. A guide that comments
on everything stops being read.

## 11. Persistence

Local-first. Everything works with no network; sync is an addition, never a
dependency.

Views read simple lists through `@Query`. Everything *derived* — Today's Signal,
momentum, the wheel, the ratio, capacity, review snapshots — goes through a
service. That is the line: SwiftData is excellent at fetching and observing, and
fighting it for a plain list creates more noise than it removes, but no view
should ever contain the arithmetic that decides what matters.

Services own the sequences no view should have to remember. Completing a task
logs activity, awards experience, unblocks dependents, moves project momentum,
advances a recurrence and may close a milestone — identically whether the
completion came from a list, a focus session, a widget or a Shortcut.

Two constraints are honoured throughout so CloudKit can be switched on later as
configuration rather than migration: **every property is optional or defaulted**,
and **nothing uses a unique constraint**, which CloudKit cannot enforce.

If the store cannot be opened, the app falls back to an in-memory store and says
so in a banner. The user gets a working app and a clear warning instead of a dead
icon, and their file on disk is left untouched for recovery.

Planned path: SwiftData, then CloudKit for Apple-device sync, then an optional
server-backed store for cross-platform. `SpokenKit` has no persistence knowledge
at all, so that last step never touches the scoring logic.

## 12. Calendar

EventKit, wrapped in `CalendarService`.

EventKit rather than any provider API on purpose: a Google account already
configured in iOS Settings appears here for free, with no OAuth flow, no tokens
in the Keychain and nothing to keep in sync. A direct provider integration can
be added later behind this same surface.

Permission is never assumed. iOS 17's write-only grant is modelled as its own
case — enough to add a block, not enough to show someone's day — and every
denial produces an explanation rather than a mysteriously empty week. Calendar
data is read for capacity arithmetic and conflict warnings; events are only
written when the user explicitly asks, and a failed write reports itself rather
than pretending it worked.

## 13. Notifications

`UserNotifications`, scheduled locally. Nothing about anyone's plans leaves the
device.

Ten kinds, one `NotificationPreference` row each. **Only the three planning
prompts are on by default.** An app that notifies about everything has become the
noise it set out to filter.

Rescheduling is cancel-then-rebuild rather than incremental, so a preference
change can never leave an orphaned reminder behind, and only identifiers prefixed
`spoken.` are ever cancelled. iOS caps pending local notifications at 64, so the
task-due budget is spent on the highest-signal work rather than the first twenty
rows found.

## 14. MVP milestones

See [ROADMAP.md](ROADMAP.md) for what is built, what is left, and what is
deliberately deferred.
