# Spoken

A personal operating system for iOS — task management, goals, projects, roles,
life areas, KPIs, planning, calendar, costs and progress — built around one
distinction:

**Signal** is work that moves something you actually care about forward.
**Noise** is work that looks productive but does not deserve your attention
right now.

Noise is a statement about timing, not worth. The app is built to help someone
understand what matters, decide what deserves their time, execute it, and see
the difference it made.

## Layout

```
SpokenKit/          Pure Swift domain layer — Foundation only. Compiled, 89 tests.
Spoken/             The iOS app: SwiftData models, services, design system, features.
Spoken.xcodeproj/   One app target, iOS 17+, Swift 6.
Tools/              Project-file and syntax verification.
docs/               Architecture and roadmap.
```

`SpokenKit` holds everything that decides what matters — the Signal Engine,
momentum, gamification, the signal ratio, the Personal Wheel, capacity, money
and recurrence. It knows nothing about SwiftUI, SwiftData or iOS, which is what
makes it testable in isolation and portable to a future backend.

## Getting started

```bash
open Spoken.xcodeproj            # Xcode 16+, iOS 17 deployment target
swift test --package-path SpokenKit
```

Verification that runs anywhere, including Linux CI:

```bash
Tools/validate-pbxproj.py        # structural check of project.pbxproj
Tools/check-swift-syntax.sh      # parse-checks every app source file
```

## Status

The domain layer is compiled and tested. **The app target has not yet been
compiled** — it was written on Linux, so expect ordinary type errors on the
first Xcode build. See [docs/ROADMAP.md](docs/ROADMAP.md) for the full picture
and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design decisions.

## Principles

- Capture first, organise later. The inbox asks for one field.
- Urgency is not importance. A trivial task due today does not outrank
  consequential work.
- Activity is not progress. Fifteen small completions do not outweigh one
  milestone.
- Rest is intentional, not a gap. It protects streaks and never counts as noise.
- Every score explains itself, and the user can always overrule it.
- The app must not become noise. If a feature costs more administration than the
  value it returns, it gets simplified.
