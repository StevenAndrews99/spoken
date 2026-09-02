# Expo SDK 54 — pinned deliberately

This app targets **Expo SDK 54**. Do not upgrade it, and do not read the docs
for a newer SDK: <https://docs.expo.dev/versions/v54.0.0/>

The pin exists because the app is tested on a physical iPhone through **Expo
Go**, and Expo Go can only open projects built against the SDK that its own
App Store build ships with. npm and Expo's versions API both list SDKs whose
Expo Go client has not shipped yet, so neither is authoritative. The only
source that is:

```sh
curl -s "https://itunes.apple.com/lookup?bundleId=host.exp.Exponent" \
  | python3 -c "import json,sys; print(json.load(sys.stdin)['results'][0]['version'])"
```

Match the app's SDK to that number. Raising it past what Expo Go ships gives
"Project is incompatible with this version of Expo Go" on the device, with
nothing in the terminal to explain it.

# Node 22.5 or newer

Tests run the real SQL against `node:sqlite`, which needs Node >= 22.5. The
device uses `expo-sqlite`; both sit behind the `SqlDatabase` adapter so the
same statements are exercised in both places.

# Before pushing

`npm run verify` — typecheck, the vitest suite, and an `expo export` bundle
check. It cannot catch render loops or visual regressions; those still need
the phone.
