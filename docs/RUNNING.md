# Running Spoken on your iPhone

## What you need

- **Expo Go** from the App Store on your iPhone.
- **Node.js 22 or later** on your Mac. `npm` and `npx` come with it; if the
  terminal says `command not found: npm`, Node is not installed yet — see
  below.
- Your phone and your Mac on the same Wi-Fi network.

## Installing Node

Check first:

```bash
node --version
```

If that prints `v22` or higher, skip ahead. If it says `command not found`,
download the **LTS** installer from [nodejs.org](https://nodejs.org) and run it.
It is a normal macOS `.pkg` — double-click, next, done. Then **open a new
terminal window**, because the existing one will not have picked up the new
`PATH`.

With Homebrew, `brew install node` works too.

Node 22 is the floor rather than 20 because the test suite uses Node's built-in
`node:sqlite`, which arrived in 22.5. The app itself runs on 20, but
`npm run verify` will not.

## Start it

```bash
cd mobile
npm install          # first time only
npx expo start
```

Then point your iPhone's **Camera** app at the QR code in the terminal and tap
the notification. Expo Go opens the app.

Edit any file under `mobile/src` and the phone reloads in about a second. Shake
the phone for the developer menu.

If the QR code will not connect — a corporate network, a VPN, or the two
devices on different subnets — run `npx expo start --tunnel` instead. It routes
through Expo's relay, which is slower but works from anywhere.

## First launch

Onboarding asks five short questions, all skippable. If you would rather see
the app with something in it, tap **Skip and explore with sample data** — that
loads a realistic set of projects, goals, tasks, purchases and two weeks of
history, so every screen has something to show. You can also load it later from
**More › Load sample data**.

Sample data is added alongside anything you already have, never instead of it.

## Verifying a change

```bash
cd mobile
npm run verify       # typecheck, 111 tests, and a full Metro bundle
```

The bundle check is the one that matters most before you reach for your phone:
it runs the same Metro build Expo Go does, so a broken import fails on your Mac
in a few seconds rather than as a red screen on the device.

Individually:

```bash
npm run typecheck    # tsc over the whole app
npm run test         # domain, database and service tests
npm run bundle:check # metro bundle for iOS
```

## Where things live

```
mobile/src/domain/    Pure logic: the Signal Engine, momentum, XP, the wheel,
                      money, recurrence. No React, no database, no I/O.
mobile/src/db/        SQLite schema, repositories and row mappers.
mobile/src/services/  Orchestration: the sequences a screen shouldn't own.
mobile/src/app/       Screens (expo-router file-based routing).
mobile/src/ui/        Reusable components.
mobile/src/design/    Tokens: colour, spacing, type, formatting.
```

## "Project is incompatible with this version of Expo Go"

This means the project's Expo SDK is **newer** than the Expo Go on your phone.
It is not a problem with your device or your install, and reinstalling Expo Go
will not fix it.

The cause is a release lag: a new Expo SDK appears on npm well before the
matching Expo Go clears App Review, so `create-expo-app@latest` happily
produces a project that no released Expo Go can open.

This project targets **SDK 54**, which is what the App Store build of Expo Go
supports.

### Checking, rather than guessing

The authoritative answer is the App Store's own record. Expo Go's version number
tracks the SDK it supports, so this one command tells you which SDK to target:

```bash
curl -s "https://itunes.apple.com/lookup?bundleId=host.exp.Exponent&country=us" \
  | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const a=JSON.parse(d).results[0];console.log('Expo Go on the App Store:',a.version,'-> target SDK',a.version.split('.')[0]);});"
```

The npm registry and Expo's own versions API both list SDKs that Expo Go cannot
yet run, so neither is a safe source for this. Only the App Store knows what is
actually installable.

### Changing the SDK

```bash
cd mobile
npm pkg set dependencies.expo="~54.0.37"   # the version you need
rm -rf node_modules package-lock.json      # mixed SDKs cause ERESOLVE conflicts
npm install
npx expo install --check                   # lists every package that is now wrong
```

Then set each package `--check` names to its expected version in `package.json`
and reinstall. Pinning `expo` alone leaves React Native, React and every Expo
module stranded on the old SDK, which fails in confusing ways much later.

Two things that bite here:

- **`app.json` plugins outlive their packages.** `expo install --fix` adds
  plugin entries; if you later remove a package the build fails with
  `Failed to resolve plugin for module`. Keep the `plugins` list to packages you
  actually have.
- **Always finish with `npm run verify`.** A downgrade that typechecks can still
  fail to bundle.

## Known limits of Expo Go

Expo Go runs a fixed set of native modules, so a few things behave differently
than they would in a standalone build:

- **Push notifications do not work in Expo Go.** Local, scheduled reminders do.
- **Calendar access** uses Expo Go's own permission strings rather than
  Spoken's, so the iOS prompt says "Expo Go" instead of "Spoken".
- The app identifier is Expo Go's, so data does not carry over to a standalone
  build later.

None of these affect judging the product. When you outgrow them, `npx expo run:ios`
builds a real standalone app on your Mac with Spoken's own identity and
permission strings.

## The native SwiftUI app

`Spoken.xcodeproj` and `SpokenKit/` are the original native implementation. They
stay in the repository as reference — the Swift domain layer is where the
engines were designed and tested first, and its 89 tests are the specification
the TypeScript port was checked against. Nothing in the Expo app depends on it.
