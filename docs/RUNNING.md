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
It is not a problem with your device or your install.

The cause is a release lag: a new Expo SDK appears on npm days or weeks before
the matching Expo Go clears App Review, so `create-expo-app@latest` can produce
a project no released Expo Go can open yet.

The project targets **SDK 56**, which is what the App Store build of Expo Go
supports. If you ever see this error again:

1. Open Expo Go on the phone and note its version (on the profile/settings tab).
2. Compare against the SDK-to-client mapping:

   ```bash
   curl -s https://api.expo.dev/v2/versions/latest \
     | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const v=JSON.parse(d).data;for(const [k,s] of Object.entries(v.sdkVersions))console.log('SDK',k,'needs Expo Go',s.iosClientVersion);});"
   ```

3. Pin the project to the newest SDK your Expo Go supports:

   ```bash
   npm pkg set dependencies.expo="~56.0.21"   # or whichever version
   npm install
   npx expo install --fix                      # realign every other package
   npm run verify                              # confirm nothing broke
   ```

Always run `npx expo install --fix` after changing the SDK. Setting the `expo`
version alone leaves React Native, React and every Expo module on their old
versions, which fails in confusing ways.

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
