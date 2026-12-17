---
name: android-device
description: Use when running the dev build on the Android phone (pnpm android / android:usb), building or installing a release APK, or when measuring anything on the device with adb — screenshots, uiautomator dumps, screen recordings, animation frame timing.
---

# Android device: installing and measuring

The version rules (bump before a release APK, a version decrease needs an uninstall) are summarised in the root `AGENTS.md` and written up in the `release` skill; they apply regardless of this skill.

## Installing a release APK

**Installing on a phone without the Mac.** `pnpm android:apk` builds a standalone release APK (arm64 only, ~44 MB) with the JS bundle embedded, at `android/app/build/outputs/apk/release/app-release.apk`. `pnpm android:install` pushes it over `adb`, or copy the file to the phone and open it. It needs no Metro and no cable once installed, which is what makes the app usable during the day. Two things to know. **`EXPO_PUBLIC_*` values are inlined at build time**, so the APK carries whatever `.env` held when it was built. And the release build is signed with the **debug keystore** (Expo's template default) — which is a _fixed file the template ships_, not a key generated per project, so **reinstalling over an existing install just works**.

That last one used to say the opposite here: that `npx expo prebuild --clean` regenerates the key and Android then refuses to install over the existing app, so uninstall first. **It is wrong, and it was costing an uninstall nobody needed** — which clears the Supabase session and the local settings. Measured on 2026-10-28, installing v0.27.1 over v0.27.0:

- Every prebuild clears and recreates `android/`, `debug.keystore` included. **`--clean` is not what does it**; a plain `npx expo prebuild -p android` does it too.
- The file that lands is byte-identical each time. Before and after `npx expo prebuild --clean -p android`: `shasum -a 256` of `android/app/debug.keystore` is `221e0a31…f39f5e58` both times, and the certificate is the standard `CN=Android Debug`, `SHA256 FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`.
- `adb install -r` of the freshly prebuilt APK answered `Success` over the existing install, and the Google session and the device settings survived it.

**The install failure that _is_ real is the other one**, and it is easy to confuse with this: a deliberate version _decrease_ gets `INSTALL_FAILED_VERSION_DOWNGRADE`, which no flag rescues and which does need the uninstall. That one is measured and written up in the `release` skill.

## Measuring on the device

**And the three tools that lie while you measure on it.** Each one cost an attempt, and all three fail the same way: not with an error, but by handing back something plausible.

- **`uiautomator dump` cannot work while the app is animating.** It needs an idle window, and a walk in progress animates its sweep forever — so during a walk the command simply does not work. It fails with exit 1 and no message, and **if you have redirected that away, `cat` of the target path returns whatever dump was left on the phone last time.** Measured: it produced a screen dated three weeks earlier, with a measure in a wording three versions old, and the defect it appeared to show did not exist. While anything moves, `adb exec-out screencap -p` is the only source. A dump taken mid-animation also returns **bounds with the bottom above the top** (`[60,1770][426,1620]`), which reads as a laid-out element and is not one.
- **`qlmanage -t -s N` bounds the LARGER dimension, not the width.** A phone recording is portrait, so `-s 1220` on a 1220×2656 video yields frames **560 px wide**, and every coordinate taken from the device points somewhere else. Measured: four frames of a goal bar all read as "100% empty track" because the crop was sampling the margin. Scale device coordinates by `frame_width / 1220` before cropping.
- **A tap is swallowed whenever the screen has slept between commands**, which it does during any `sleep` longer than the display timeout. The first tap wakes the device and is consumed. Spend it deliberately: `KEYCODE_WAKEUP`, then a tap on empty space, then the real one. Never a double tap on the same control to force it through — on a toggle like the walk button that stops the walk and starts a new one.

**Measuring an animation needs a recording, not a burst of screenshots.** `adb exec-out screencap -p` takes about half a second, so it cannot sample anything shorter than a couple of seconds. `adb shell screenrecord --time-limit N --bit-rate 12000000` captures at the display's own rate; pull it and cut frames out with `avconvert --start T --duration 0.05` plus `qlmanage -t`. There is **no `ffmpeg` on this machine**, so each frame costs the better part of a minute — bracket the moment coarsely first and then bisect, rather than sampling a whole clip. Pixel values come out of `sips -s format bmp`, which Python can parse with no dependencies.

**A measurement on the device is worth the trouble, and this is what it bought once:** the goal bar's ground wipe was reported as instant twice. The frames said it ran 710 ms against the 700 in the source, matched its easing curve to within a point, and sat at **53% of the bar at the halfway point in time where the previous curve had measured 95%** — which is the whole difference between a jump and a journey, and is not a thing anybody can see by watching.

## Running the dev build and building on this Mac

- **`pnpm android` depends on the phone reaching the Mac over WiFi.** It launches the app pointed at the dev server's **LAN IP**, so mobile data, another network or a firewalled port 8081 leaves the app sitting on the splash screen with no error at all — nothing in the log says the bundle never arrived. `pnpm android:usb` (`expo start --localhost --dev-client --android`) serves on `127.0.0.1` through the `adb reverse` Expo sets up itself, so it works on the cable alone. `--dev-client` is not optional there: without it the CLI opens `exp://`, which lands in **Expo Go** on a phone that has it installed, and Google sign-in cannot work there.
- **The Android toolchain needs JDK 17.** A newer JDK fails the CMake configuration tasks with "A restricted method in java.lang.System has been called": JEP 472 escalates native access from an unnamed module to an error from JDK 24 on, and AGP trips it. Gradle 9.3.1 itself supports up to JDK 25, so this is AGP against the JDK rather than a Gradle limit. Point `JAVA_HOME` at a JDK 17.
- **`android/` and `ios/` are generated and gitignored.** After changing `scheme`, `android.package` or anything else identity-shaped in `app.json`, regenerate with `npx expo prebuild --clean -p android` — an existing directory keeps the old values. **The version is one of those things:** bumping `package.json` moves what Expo resolves and what the JS reads, but `android/app/build.gradle` keeps the `versionName` written at the last prebuild, so the APK lied about being 1.1.0 until `npx expo prebuild -p android` had run. The debug keystore does not survive either way — every prebuild rewrites it — but the file that lands is byte-identical every time, which is what lets the new APK install over the old one.
- **`prebuild` deletes `android/local.properties`,** and Gradle then cannot find the SDK (`SDK location not found`). That file is generated, gitignored, and re-armed as a trap on every prebuild, so `android:apk` and `android` set `ANDROID_HOME` themselves — defaulting to `$HOME/Library/Android/sdk` and deferring to the environment when it is already set.
