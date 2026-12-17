---
name: release
description: Use when bumping the version, writing a chore(release) commit, building a release APK, or deciding a version number — versionCode, app.config.js, Metro caching of the app identity.
---

# Release: the version and what it names

The rules themselves (one release commit per version, `CHANGELOG.md`, never decrease the version) are in the root `AGENTS.md`. This is the mechanics behind them.

- **Pre-MVP the version is `0.x`,** so that reaching 1.0.0 means something. `versionCode` is derived as `major * 10000 + minor * 100 + patch`, which stays monotonic all the way from 0.2.0 (200) to 1.0.0 (10000) — **except across a deliberate version _decrease_,** where Android refuses the install with a downgrade error. Measured: `adb install -r -d` does **not** rescue it either — Android 15 honours `-d` only for a debuggable APK, and a release build is refused with `INSTALL_FAILED_VERSION_DOWNGRADE`. The only route is `adb uninstall com.petfile.app` first, which clears the Supabase session (one Google sign-in to restore) and the local settings; the pet, the photo and the log are all server-side and survive. **So decide the version scheme before handing out a build, not after.**
- **The version lives in `package.json`, and `app.config.js` is what makes that true.** `app.json` stays the readable base and the config function overrides `version` and derives `android.versionCode` from it, so there is one number to bump. **The commit hash is the half that needs no discipline.** `app.config.js` reads `git rev-parse --short HEAD` into `extra.commit` and the footer shows `v1.2.0 · 6bae961`, with a trailing `+` when the tree was dirty at build time. The version only separates two builds if somebody remembered to bump it, and twice it was not: a phone three commits behind showed a number that agreed with the repo, and two rounds of "is this stale?" followed. Where git is unavailable — EAS, a tarball, CI — the hash is simply absent.

**Metro caches the resolved app config**, so a version or commit change does not reach a running dev server or a warm bundle cache. `expo start --clear` (or deleting `$TMPDIR/metro-*`) is what makes the new identity appear — which is a sharp irony for the one feature whose whole job is saying which build you are looking at.

It names the **native build**, not the JS bundle: `expo-constants` reads the `app.config` embedded in the APK, so a dev build reports the version it was compiled at while Metro serves newer JavaScript. That is correct for catching a stale install and no help at all for catching stale JS. **Bump it before building a release APK**: a stale install and a fresh one both claiming `1.0.0` cost an afternoon of chasing a bug that was already fixed, which is why the version now shows at the foot of the login screen and of Ajustes.
