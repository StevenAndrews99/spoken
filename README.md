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
mobile/             The app. React Native + Expo, runs in Expo Go. 111 tests.
  src/domain/       Pure TypeScript logic — no React, no database, no I/O.
  src/db/           SQLite schema, repositories, mappers.
  src/services/     Orchestration between the two.
  src/app/          Screens (expo-router).
  src/ui/           Components.
  src/design/       Tokens and formatting.

SpokenKit/          The original Swift domain layer. 89 tests. Reference.
Spoken/             The original SwiftUI app. Reference.
Spoken.xcodeproj/
Tools/              Verification for the Swift side.
docs/               Architecture, roadmap, running instructions.
```

The domain layer holds everything that decides what matters — the Signal
Engine, momentum, gamification, the signal ratio, the Personal Wheel, capacity,
money and recurrence. It knows nothing about React, SQLite or iOS, which is what
makes it testable in isolation and portable.

It exists twice, in Swift and TypeScript, and the TypeScript port carries all 89
of the Swift tests. That is not duplication for its own sake: the Swift version
is where the engines were designed under test, and its suite is the
specification the port was checked against.

## Running it on your phone

```bash
cd mobile
npm install
npx expo start        # scan the QR code with your iPhone camera
```

Full instructions, including the sample data and what Expo Go can and cannot
do, are in [docs/RUNNING.md](docs/RUNNING.md).

## Verifying

```bash
cd mobile && npm run verify
```

Typechecks the whole app, runs 111 tests, and produces a real Metro bundle —
the same build Expo Go loads, so a broken import fails on your machine rather
than as a red screen on the device.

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
