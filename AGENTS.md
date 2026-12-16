# AGENTS.md

This file provides guidance to agentic AI tools when working with code in this repository.

## Constraints

- Package manager: **pnpm** only. pnpm's default symlinked `node_modules` breaks Metro and native builds, so the repo root carries an `.npmrc` / `pnpm-workspace.yaml` forcing `node-linker=hoisted` (a flat, npm-like `node_modules`). Never remove that setting or run `pnpm install` without it in place.
- TypeScript **strict mode** is enabled; no `any` in committed code.
- Dark mode only in v0. Every colour comes from the Nordic Ice tokens — no raw hex values in components.
- Screens must never import `@supabase/supabase-js`. The only import site in app code is `lib/supabase.ts` — `e2e/auth.ts` also uses `createClient` directly, but that is test setup, not app runtime.
- Conventional Commits for every commit (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `build:`).
- **v0 auth is Google OAuth only.** Magic links are out of scope for v0. There is **no development-mode auth bypass** — every environment, including local dev, requires a real Google sign-in. Do not add one, and do not write code or docs that imply one exists.
- **Google OAuth requires a native dev build.** Expo Go cannot handle the custom-scheme redirect this flow needs. `pnpm android` / `pnpm ios` produces the dev build; the web target runs under `pnpm web`.
- **`pnpm android` depends on the phone reaching the Mac over WiFi.** It launches the app pointed at the dev server's **LAN IP**, so mobile data, another network or a firewalled port 8081 leaves the app sitting on the splash screen with no error at all — nothing in the log says the bundle never arrived. `pnpm android:usb` (`expo start --localhost --dev-client --android`) serves on `127.0.0.1` through the `adb reverse` Expo sets up itself, so it works on the cable alone. `--dev-client` is not optional there: without it the CLI opens `exp://`, which lands in **Expo Go** on a phone that has it installed, and Google sign-in cannot work there.
- **The Android toolchain needs JDK 17.** A newer JDK fails the CMake configuration tasks with "A restricted method in java.lang.System has been called": JEP 472 escalates native access from an unnamed module to an error from JDK 24 on, and AGP trips it. Gradle 9.3.1 itself supports up to JDK 25, so this is AGP against the JDK rather than a Gradle limit. Point `JAVA_HOME` at a JDK 17.
- **Delete the pre-MVP paragraph at the top of `CHANGELOG.md` when the version reaches `v1.0.0`.** It explains a rule that stops existing at that moment, and the file carries an HTML comment saying so. The app's renderer skips those comments, so notes to editors can live in the file without reaching a reader.
- **Every feature and every bugfix gets a version, and `CHANGELOG.md` is where they are written down.** **One release commit per version** (`chore(release): vX.Y.Z`) carries that version's `package.json` bump and its whole changelog entry together; the feature and fix commits around it leave both alone. **A branch usually carries one**, because one merge is usually one version — but a branch long enough to ship twice carries two, and the rule that matters is that neither of them is split, not that there is only ever one. `feat/goal-bar-motion` did exactly that: v0.14.0 for the sweep and the four-beat close, v0.15.0 for the tiers. Nothing is lost by it — both entries exist, `versionCode` stays monotonic, and each release commit still says in one place what that build contains. **Do not go back and merge two of them into one**: the second version was a real build and collapsing it would erase a number somebody's phone may be running. What is never allowed is deferring the bump or the entry past the branch — a merged branch without its version is a build nobody can tell apart from the last. The changelog is the one place that says what a build on somebody's phone actually contains. Keep the voice of the other docs: say what changed and why it was wrong, not "fixed a bug". Versions recorded in retrospect say so.
- **Pre-MVP the version is `0.x`,** so that reaching 1.0.0 means something. `versionCode` is derived as `major * 10000 + minor * 100 + patch`, which stays monotonic all the way from 0.2.0 (200) to 1.0.0 (10000) — **except across a deliberate version _decrease_,** where Android refuses the install with a downgrade error. Measured: `adb install -r -d` does **not** rescue it either — Android 15 honours `-d` only for a debuggable APK, and a release build is refused with `INSTALL_FAILED_VERSION_DOWNGRADE`. The only route is `adb uninstall com.petfile.app` first, which clears the Supabase session (one Google sign-in to restore) and the local settings; the pet, the photo and the log are all server-side and survive. **So decide the version scheme before handing out a build, not after.**
- **The version lives in `package.json`, and `app.config.js` is what makes that true.** `app.json` stays the readable base and the config function overrides `version` and derives `android.versionCode` from it, so there is one number to bump. **The commit hash is the half that needs no discipline.** `app.config.js` reads `git rev-parse --short HEAD` into `extra.commit` and the footer shows `v1.2.0 · 6bae961`, with a trailing `+` when the tree was dirty at build time. The version only separates two builds if somebody remembered to bump it, and twice it was not: a phone three commits behind showed a number that agreed with the repo, and two rounds of "is this stale?" followed. Where git is unavailable — EAS, a tarball, CI — the hash is simply absent.

**Metro caches the resolved app config**, so a version or commit change does not reach a running dev server or a warm bundle cache. `expo start --clear` (or deleting `$TMPDIR/metro-*`) is what makes the new identity appear — which is a sharp irony for the one feature whose whole job is saying which build you are looking at.

It names the **native build**, not the JS bundle: `expo-constants` reads the `app.config` embedded in the APK, so a dev build reports the version it was compiled at while Metro serves newer JavaScript. That is correct for catching a stale install and no help at all for catching stale JS. **Bump it before building a release APK**: a stale install and a fresh one both claiming `1.0.0` cost an afternoon of chasing a bug that was already fixed, which is why the version now shows at the foot of the login screen and of Ajustes.

- **`android/` and `ios/` are generated and gitignored.** After changing `scheme`, `android.package` or anything else identity-shaped in `app.json`, regenerate with `npx expo prebuild --clean -p android` — an existing directory keeps the old values. **The version is one of those things:** bumping `package.json` moves what Expo resolves and what the JS reads, but `android/app/build.gradle` keeps the `versionName` written at the last prebuild, so the APK lied about being 1.1.0 until `npx expo prebuild -p android` had run. The debug keystore does not survive either way — every prebuild rewrites it — but the file that lands is byte-identical every time, which is what lets the new APK install over the old one.
- **`prebuild` deletes `android/local.properties`,** and Gradle then cannot find the SDK (`SDK location not found`). That file is generated, gitignored, and re-armed as a trap on every prebuild, so `android:apk` and `android` set `ANDROID_HOME` themselves — defaulting to `$HOME/Library/Android/sdk` and deferring to the environment when it is already set.

## Secrets

- `.env` is gitignored and is filled in **by the user only**. No agent may `cat`, `Read`, `grep`, `echo`, or otherwise print its contents, and no key value may ever appear in a commit, a log, a test fixture, or the conversation. Agents needing the values run the process that reads `.env` — they do not read it themselves.
- `.env.example` is committed with placeholders only.
- **`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` are not secrets.** Every `EXPO_PUBLIC_*` variable is inlined into the client bundle and is extractable by anyone with the app. The anon/publishable key is a public identifier; data is protected by the RLS policies in `supabase/migrations/`, not by hiding it.
- **Actual secrets, which never enter the repo or any agent's context:** the Supabase `service_role` key (unused in v0 — the app must never reference it) and the Google OAuth **client secret**, which is pasted directly into the Supabase dashboard so that Supabase performs the token exchange server-side.
- The pre-commit hook (`.githooks/pre-commit`) also **formats what is being staged** with Prettier and re-stages it, so class order and code style are decided once rather than churning between editors. One sharp edge: a partially staged file (`git add -p`) gets the rest of its working copy staged too, because Prettier rewrites whole files. The hook blocks committing `.env` (or any `.env*` other than `.env.example`) and content shaped like a secret (`service_role` assignments, Supabase JWTs, `sb_secret_...`, `GOCSPX-...`). `pnpm install` wires it via the `prepare` script (`git config core.hooksPath .githooks`). Never bypass it with `--no-verify`.

  **And it can invalidate a generated file after the gate has run.** `scripts/changelog.mjs` turns `CHANGELOG.md` into a module and a test fails when the two drift — but the hook prettifies `CHANGELOG.md` _during_ the commit, after `pnpm test` has passed. Prettier writes emphasis as `_x_` where the entry was typed `*x*`, so the release commit for v0.28.0 landed with a generated module that no longer matched its source and a red test nobody saw. **Run `node scripts/changelog.mjs` and re-run the test after the commit that touches `CHANGELOG.md`**, or write the entry in Prettier's own markdown style to begin with.

- For future EAS builds, secrets go in EAS environment variables (encrypted server-side), never in the repo.

## Commands

```bash
pnpm install            # install deps (wires the pre-commit hook via `prepare`)
pnpm start              # expo start
pnpm web                # expo start --web
pnpm android            # expo run:android — compiles, installs and launches the native dev build
pnpm android:usb        # relaunch the installed dev build over the cable, no rebuild
pnpm ios                # expo run:ios — same for iOS
                        # `pnpm start` then `a` attaches to an already-installed dev build
                        # without recompiling. Google sign-in needs one of these, never Expo Go.
pnpm test               # Jest — pure domain logic (pet validation, RPC mapping)
pnpm test:e2e           # Playwright end-to-end
pnpm test:e2e:ui        # Playwright end-to-end, UI mode / trace viewer
pnpm android:apk        # a standalone release APK, arm64 only — no Metro, no cable after install
pnpm android:install    # adb install -r of that APK
pnpm format             # prettier --write . (the pre-commit hook does this for staged files)
pnpm format:check       # prettier --check .
pnpm lint               # eslint . — flat config on eslint-config-expo, plus this project's invariants
pnpm lint:fix           # eslint . --fix
pnpm typecheck          # tsc --noEmit — ESLint does not check types; this does
```

## Linting

`eslint.config.js` extends `eslint-config-expo/flat` and adds the rules that matter here. Three of them enforce invariants this file used to state and nobody could check:

- **`Text` is never imported from `react-native`** outside `components/ui/Text.tsx` — the wrapper is the only thing applying the typeface on native.
- **`@supabase/supabase-js` is never imported** from `app/` or `components/`.
- **No `any`** in committed code.

Two more are errors rather than Expo's default warnings, because they catch defects that look like data bugs: `react-hooks/exhaustive-deps` and the React Compiler rules (`react-hooks/refs`, `react-hooks/set-state-in-effect`). The last one is worth knowing about before writing an effect: **an effect that keeps one piece of state in step with another is almost always derived state**, and it will be reported. Both forms' "forgive on input" and both has-pet checks were rewritten that way.

**ESLint is pinned to 9.** `eslint-plugin-react` (via `eslint-config-expo`) is not compatible with 10 — it fails with `contextOrFilename.getFilename is not a function` before linting a single file.

## Definition of done

- `pnpm lint` passes.
- `pnpm typecheck` passes. **ESLint does not check types**, so with `strict` on and "no `any`" as a rule, leaving the type checker outside the gate means the one tool that enforces half of those rules runs only when somebody remembers — and on the branch that added this line it caught a null-narrowing error the linter was never going to see.
- `pnpm test` passes.
- `pnpm test:e2e` passes.
- No new raw hex colours; only Nordic Ice tokens.
- No screen imports `@supabase/supabase-js` directly.
- No secret material (service_role key, Google client secret, `.env` contents) appears in a diff, commit, log, or test fixture.
- Commit messages follow Conventional Commits.

## Commits

Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `build:`, …), imperative mood, lowercase description, no trailing period. One commit = one purpose — don't mix a feature with an unrelated refactor.

## Architecture

Expo Router file-based routing over a Supabase backend.

```
app/                     → Expo Router routes (routes only — no shared UI)
  (auth)/                → login
  (tabs)/                → authenticated shell (home, health, profile)
components/ui/            → the design-system primitives every screen composes
  Screen.tsx              → page container; one of the two places window insets are consumed
  Sheet.tsx               → bottom sheet: scrim, panel, and the keyboard inset a Modal needs
  MonthCalendar.tsx       → a month of days, each saying what happened on it
  calendar.ts             → the Nordic Ice theming both date pickers share
  Version.tsx             → the build's version, at the foot of login and Ajustes
  keyboard.ts             → how much of the screen the software keyboard covers
  Fab.tsx                 → the floating action, and the menu it opens
  Slider.tsx              → one value along a range, in-house rather than native
  Chip.tsx                → selector chip + ChipGroup (exclusive single-select row)
  Group.tsx               → hairline-outlined form section
  NavRow.tsx              → a quiet row that goes somewhere: label left, chevron right
  Toast.tsx               → transient message; ToastProvider hosts it above the navigator
  ErrorNote.tsx           → a failure said where it happened: red mark, neutral sentence
  Celebration.tsx         → one-shot confetti; CelebrationProvider hosts it above the navigator
  Checkbox.tsx            → voluntary boolean flag, unchecked by default
  DateField.tsx           → date display + in-house picker (month+year when approximate)
  TimePicker.tsx          → the clock face behind a time field's own glyph
  BreedField.tsx          → breed combobox: suggests from a list, accepts free text
  TextField.tsx           → labelled input; label linked for readers, unit inside the field
  FieldLabel.tsx          → the uppercase field label
  Text.tsx                → text in the app's typeface; the only Text app code imports
  Avatar.tsx              → the pet's photo, or its initial when there is none
  AvatarEditor.tsx        → framing that photo against the circle it appears in
  PetSwitcher.tsx         → the household's faces in a strip; the sheet is now the overflow path
  Button.tsx              → primary / outlined / secondary / link, with a danger tone
  LoadingScreen.tsx       → full-screen busy state
  tokens.ts               → Nordic Ice values for RN props className can't reach
lib/                      → domain logic and data access
  supabase.ts             → the only import site for @supabase/supabase-js in app code
  auth.tsx                → session context / Google OAuth
  settings.tsx            → how this tutor wants the app to read, on their device
  walk.ts                 → the walk still happening, which is a fact about the app and not about the dog
  pending.ts              → a stop the phone could not tell the server about yet, and how it replays it
  pet.tsx                 → which pet this phone is attending to, and the row it resolves and publishes
  pets.ts                 → pet validation, create, edit and delete
  photos.ts               → the pet's photo: pick, upload, and sign a read URL
  events.ts               → the day's log: walks, meals, medication and incidents, all one table
  weights.ts              → the weight line: a date rather than an instant, and one value a day
  treatments.ts           → vaccines, deworming and antiparasitics, and when the next one is due
  vets.ts                 → the two clinics, and how to reach them
  stools.ts               → what a walk's stools were like, on a scale whose healthy value is the middle
  failures.ts             → the timeout on every request, and its message in the app's voice
  toasts.ts               → what makes two toasts the same toast, and what a repeat does
  dates.ts                → the ISO/DD-MM-AAAA conversion at the edge
  clock.ts                → where a time sits on a clock face, and back again
  age.ts                  → the age from a birth date, and the life stage it lands in
  framing.ts              → the crop maths behind the avatar editor
  duration.ts             → minutes in and out of "1h 30m"
  breeds.ts               → the breed list and what counts as "mestizo"
  limit.ts                → how long a note may be, and what that means for one already longer
  markdown.ts             → the block shapes of a note: heading, bullets, numbers, paragraph
  goalbar.ts              → which of three things the goal bar does when a walk is closed
  strip.ts                → how many faces fit beside the gear before they have to stack
supabase/migrations/      → Postgres schema, RLS policies, RPC functions
e2e/                       → Playwright specs + sign-in helpers
```

All database access goes through `lib/supabase.ts`; screens never import `@supabase/supabase-js` directly. The one legitimate exception lives outside app code: `e2e/auth.ts` builds its own client to seed the Playwright session and reset test data. Pet creation is atomic via a `security definer` Postgres function (`create_pet_with_owner`) that writes both the `pets` row and its `pet_owners` membership in one transaction, so a pet can never exist without an owner.

There is no `households` concept in the data model. `pets` relates to users through `pet_owners`, which stopped being a plain join table in `0007_sharing_roles.sql`: it carries a **level** and an **end**. Four roles — `owner`, `tutor`, `sitter`, `relative` — plus an `expires_at` that an `owner` may never have (a check constraint, not a convention: an expired owner reads as `relative` and leaves the pet with nobody who can grant). `pet_role(pet_id)` is the function to call, and it returns the **effective** role with the expiry already discounted — a lapsed `sitter` degrades to `relative`, a lapsed `relative` to null — so nothing outside it should be comparing `expires_at` to `now()`.

**Every write to `pet_owners` goes through a `security definer` function, and the table's own policies permit none.** `grant_pet_access` and `revoke_pet_access` (`0008_sharing_grants.sql`) are the only two that hand access out or take it away, `authenticated` has no `insert`/`update`/`delete` grant on the table, and only an `owner` may call them. They are not the only two functions that write the table: `create_pet_with_owner` inserts the opener's own `owner` row beside the pet it creates, which is the door that was there first and gives nothing to anybody else. The reason is one line long: an `UPDATE` policy on `pet_owners` would let a sitter raise their own role. The same discipline `create_pet_with_owner` already applied to `pets` — a table whose writes have one door is a table whose rules live in one place.

This is also why the old line here — that sharing "in a future version" would be "an `insert` into `pet_owners`, not a schema redesign" — was retired rather than ticked off. The schema did hold; the surface around it did not. `0009_role_aware_policies.sql` rewrote nineteen policies (15 on the four `public` tables that hang off a pet — `pets`, `pet_events`, `pet_weights`, `pet_treatments` — and 4 on `storage.objects`; `pet_owners`'s single read policy is `0008`'s, not one of the nineteen) so each asks _which level_ rather than _whether a member_, and `0010_authorship.sql` pinned `created_by` with three `before insert or update` triggers so the author of an entry is observed on insert, preserved on update, and can be neither declared nor moved. **None of it is on screen yet**: nothing in `app/`, `components/` or `lib/` reads `role`, `expires_at` or the three new functions, and `lib/database.types.ts` is regenerated rather than patched, so it lags until somebody runs the Supabase CLI.

Pure validation logic lives in `lib/` and is unit-tested with Jest; user-facing flows are tested with Playwright against the Expo web build.

**The pet's photo lives in Storage, and `pets.photo_url` holds an object path rather than a URL.** The `pet-photos` bucket is private (`0005_pet_photos_bucket.sql`), because a public bucket would be the one place where holding a link beats the RLS policies; `lib/photos.ts` signs a one-hour URL at render time. The path is `<pet_id>/avatar.<ext>` and writes upsert, so a pet has exactly one photo and a replacement leaves no orphan. Storage policies resolve access through `pet_owners`, the same table the `pets` policies use: since `0009`, reading the photo is `pet_role(...) is not null` — everybody with live access sees it — and replacing or deleting it is `in ('owner','tutor')`. **Those four policies write their own `exists` instead of calling `is_pet_owner`**, which is why a migration rewriting that function's callers does not reach them; `0009` had to carry them explicitly, and a `grep` for the function's name will not find them.

**Deleting a ficha deletes the row first and the object after, and `0011_orphaned_photos.sql` is what makes the second half possible.** `pet_owners.pet_id` cascades, and all four storage policies resolve through `pet_owners`, so once the `pets` row is gone there is no membership left to pass through and nobody can remove the object — which is why the SELECT **and** DELETE policies both permit an object whose first path segment is no pet's id.

**That it takes both is measured, and the first version of that file had only DELETE.** The Storage API has to _find_ an object before it can delete it, so SELECT was the binding constraint all along and the removal came back empty with the DELETE branch in force. Measured on 2026-11-03 against a database with that first version applied: `pet_photo_is_orphaned` answered `true`, `list()` returned `[]`, `createSignedUrl` answered «Object not found», and `remove()` returned `[]` **with no error**. **No `do $$` block could have caught it** — the catalog said the DELETE policy carried the branch, and it did. Only the e2e test, against the real Storage API, found it. Keep that in mind before trusting a migration's own verification block for anything that is a fact about a _service_ rather than about the schema.

Two more things about that file before touching it, both of which look like improvements:

- **The `after delete` trigger on `storage.objects` that suggests itself cannot work.** Supabase rejects a direct SQL `DELETE` on the Storage schema by default, and an exception inside an `after delete` trigger aborts the transaction that fired it — so the migration that adds it is the one that stops any ficha from being deleted at all. Where such a delete does get through, it removes the metadata row and leaves the bytes in S3, which turns an orphan somebody can list into one nobody can. Object deletes belong to the Storage API.
- **The inline `not exists (select 1 from public.pets …)` it looks like it should have been is a privilege escalation.** A subquery in a policy is evaluated as the caller, so it meets `pets`'s own RLS: a non-member sees no row for a ficha that exists, reads that as "it is gone", and may delete a live dog's photo. The question is asked by a `security definer` function for exactly that reason. `e2e/sharing-policies.spec.ts`'s «un extraño no puede quitar la foto de una ficha viva» is the test that would catch it.

**And that function does not live in `public`, because PostgREST publishes what does.** `0012_private_orphan_check.sql` moved `pet_photo_is_orphaned` to a `private` schema the API does not serve. `0011` had granted it to `authenticated` the way `0007` grants `pet_role` — right for `pet_role`, whose answer is about the caller, and wrong here, whose answer is about `public.pets`: any signed-in account could `POST /rest/v1/rpc/pet_photo_is_orphaned` and read `false` as «that ficha exists». An existence oracle, bounded only by the 122 bits of a pet id, which is why it is a hardening and not a breach. **The object itself was a different matter, and it was not bounded by that id at all**: until an abandoned photo was collected, any signed-in account could list it — `list('')` on `pet-photos` returned the deleted pet's id as a folder name — and then download, sign and remove it, with no prior relationship to that ficha. Measured on 2026-11-05 against the real Storage API, which is the only thing that could have found it: the policy's own text reads as if the id bounded it.

**`0013_photo_collectors.sql` closed that, by changing what the branch asks.** «Does this ficha exist?» is a fact about somebody else's records, which is why it could not be bounded; «was I in this household before the ficha was deleted?» is a fact about the caller. A `before delete` trigger on `pets` copies the memberships into `public.pet_photo_collectors` just before they cascade away, and the branch consults that. Three things follow that are worth knowing before touching it:

- **The timing of the trigger is load-bearing and nothing but the timing.** `after delete` would find `pet_owners` already empty and write nothing, silently, with the trigger present and enabled and pointing at the right function.
- **The subquery needs no `security definer` here, and that is the gain.** `0011` needed one because a bare subquery meets the caller's RLS and «I cannot see it» would become «it is not there». On the ledger the same mechanism is the _answer_: a row you cannot see denies, which is the safe direction.
- **The orphan test is kept beside the ledger test although it is redundant** — a ledger row already implies the ficha is gone. It stays because the two failure modes are not symmetric: with it, a trigger bug is a file nobody can collect; without it, the same bug is a live dog's photo offered to its former household.

`e2e/sharing-policies.spec.ts`'s «un extraño no ve la foto de una ficha borrada, y la casa sí» asserts both halves, and keeps its live-pet control from before the narrowing — the control never moved, because the live case was never the problem. **An orphan that predates `0013` has no ledger row and can never get one**, so it is reachable by `service_role` alone; `docs/supabase-setup.md` says to sweep before applying, and the count was zero when it was.

**The `revoke` that suggests itself takes the photos down.** A policy expression is evaluated as the querying user, function permission checks included — the same property `0011`'s trap depends on — so `authenticated` must keep `EXECUTE` or every read of every pet photo fails rather than denies. The grant stays; the **publication** is what moves. Two consequences worth knowing before touching it: a helper called from a policy needs `usage` on `private` **and** `execute` on the function, and **no `do $$` block can verify any of this** — what actually closes the door is Dashboard → API Settings → Exposed schemas not listing `private`, which lives in no catalog. `e2e/sharing-policies.spec.ts`'s «la función que decide no está publicada en la API» asserts it from outside, over the real API, by asking for the function in both schemas and requiring a refusal each time. The e2e readiness probe is `public.orphaned_photos_installed()`, which takes **no argument** on purpose: the probe it replaced asked the private function about an id, which is the oracle itself.

**The pet's photo is framed by the app, not by the OS.** `expo-image-picker` runs with `allowsEditing: false` so the whole image arrives, `components/ui/AvatarEditor.tsx` frames it against the circle it will appear in, and `lib/framing.ts` turns the stage geometry into a crop rectangle that `expo-image-manipulator` applies. The maths is in `lib/` and unit-tested for one reason: a wrong crop rectangle does not throw, it cuts the dog's ear off or asks for a pixel past the image's edge, which the native manipulator rejects outright. **`expo-image-manipulator` is a native module** — after pulling this change, a dev build has to be recompiled (`pnpm android`), not just reloaded.

**`prettier-plugin-tailwindcss` will break a class string that carries its own separator.** It sorts the classes inside a quoted string and trims it, so `` `text-primary${on ? " font-bold" : ""}` `` becomes `` `text-primary${on ? "font-bold" : ""}` `` — which compiles to `text-primaryfont-bold` the moment the condition is true. It happened to the chip and the checkbox on the commit that added the plugin, silently. **Keep the separator in the template literal, never inside the quotes** (`` `...primary ${on ? "font-bold" : ""}` ``); a trailing space in a class list costs nothing. `components/__tests__/class-strings.test.ts` fails on any ``className={`…x${`` with no space before the interpolation, so this cannot come back unnoticed.

**Installing on a phone without the Mac.** `pnpm android:apk` builds a standalone release APK (arm64 only, ~44 MB) with the JS bundle embedded, at `android/app/build/outputs/apk/release/app-release.apk`. `pnpm android:install` pushes it over `adb`, or copy the file to the phone and open it. It needs no Metro and no cable once installed, which is what makes the app usable during the day. Two things to know. **`EXPO_PUBLIC_*` values are inlined at build time**, so the APK carries whatever `.env` held when it was built. And the release build is signed with the **debug keystore** (Expo's template default) — which is a _fixed file the template ships_, not a key generated per project, so **reinstalling over an existing install just works**.

That last one used to say the opposite here: that `npx expo prebuild --clean` regenerates the key and Android then refuses to install over the existing app, so uninstall first. **It is wrong, and it was costing an uninstall nobody needed** — which clears the Supabase session and the local settings. Measured on 2026-10-28, installing v0.27.1 over v0.27.0:

- Every prebuild clears and recreates `android/`, `debug.keystore` included. **`--clean` is not what does it**; a plain `npx expo prebuild -p android` does it too.
- The file that lands is byte-identical each time. Before and after `npx expo prebuild --clean -p android`: `shasum -a 256` of `android/app/debug.keystore` is `221e0a31…f39f5e58` both times, and the certificate is the standard `CN=Android Debug`, `SHA256 FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C`.
- `adb install -r` of the freshly prebuilt APK answered `Success` over the existing install, and the Google session and the device settings survived it.

**The install failure that _is_ real is the other one**, and it is easy to confuse with this: a deliberate version _decrease_ gets `INSTALL_FAILED_VERSION_DOWNGRADE`, which no flag rescues and which does need the uninstall. That one is measured and written up under the version rules above.

**Display preferences live on the device, not in the row.** `lib/settings.tsx` keeps the time and duration formats in `AsyncStorage`: the household is two tutors with a phone each, so how the app _reads_ belongs to the person holding it, while what it _stores_ stays in Postgres. Times are still instants and durations still minutes — the formatters take the format as a parameter so `lib/` stays pure, and every call site says which side it is on. **The reading side follows the preference; the typing side never does** — a number pad cannot express a meridiem, so the two time fields always take 24-hour digits and Ajustes says so under the option.

**One validator, two forms.** `validatePetDraft` takes `PetDraft | PetEdit` and both the registration and profile screens call it; the mixed-breed coupling (`isMixedShown`, `withMixed`) lives in `lib/pets.ts` for the same reason. The two screens duplicate their _layout_ deliberately — extracting a shared form is a pending job — but anything that would be a bug if it drifted is in `lib/` and unit-tested.

Dates cross the app/database boundary in exactly one format: **ISO `YYYY-MM-DD`**, because `pets.birth_date` is a Postgres `date` and the RPC casts with `::date`, where Postgres's DateStyle makes a `DD/MM/AAAA` string ambiguous. The UI shows and collects the Spanish locale's `DD/MM/AAAA`; `lib/dates.ts` converts at the edge and is the only place that builds or parses a date string. An approximate birth date stores the 1st of the month with `birth_date_approximate = true` — **anything computing a due date must read that flag**, because the day is a placeholder, not data.

Shared UI lives in `components/ui/`, never in `app/` — `app/` holds routes. Three invariants come with it: **window insets are consumed only in `Screen` and `Sheet`** — the two page-level containers, and no screen reaches for `useSafeAreaInsets()` on its own. `Screen` keeps the primary action clear of the Android navigation bar; `Sheet` keeps a panel clear of the keyboard, which a `Modal` cannot inherit from `Screen`, **a colour needed by a React Native prop comes from `components/ui/tokens.ts`**, never a retyped hex literal, and **`Text` is imported from `components/ui`, never from `react-native`** — that wrapper is the only thing applying the typeface on native, where a bare `<Text>` falls back to Roboto (`grep -rnE '\bText\b' app components | grep 'from "react-native"'` should return nothing outside `components/ui/Text.tsx` — the word boundaries keep `TextInput` out). `global.css`'s `@theme` block stays the source of truth for anything a `className` can reach.

**`react-native-ui-datepicker` hands a `CalendarDay` an _instant_, not a date.** `day.date` arrives as `"2026-08-31T22:00:00.000Z"` for the 1st of September — Madrid is UTC+2, so local midnight is the previous day in UTC. Slicing the first ten characters looks safe and is wrong by a day for every timezone east of Greenwich, which marks the wrong cell and raises nothing. It has to go through local getters (`dayKey(new Date(day.date))`).

**`react-native-ui-datepicker`'s header arrows change the month and tell nobody.** They call its internal `onChangeMonth`, which dispatches state; the `onMonthChange` prop fires only from the month _list_. Anything that has to stay in step with the displayed month therefore cannot be fetched per month — the day view reads a window of months instead. Its `month`/`year` props do not rescue this either: they are folded into state built once, and setting them left the grid on the old month (measured).

**`classNames.day_cell` defaults to padding that eats the touch target.** `p-0.5` is 1.75dp a side on native, which took a 48.1dp column down to a 44.6dp pressable on both calendars — 60 targets under Android's floor. The cell's content is centred either way, so the padding costs the floor and buys nothing.

**A custom `components.Day` replaces the library's cell content**, so `classNames.selected`, `classNames.today` **and `classNames.day` itself** never reach it — the library applies that className only in its default branch and hands the custom branch a `style` alone. The last one costs the touch target: `calendar.ts` writes `min-h-[48px]` there and 30 day cells still measured 42.5dp. Nor can the cell be grown from the inside, because its `Pressable` is `flex: 1` inside a parent whose height is a minimum, so content never pushes it. **The only lever is the `containerHeight` prop**: `dayCell.minHeight = (containerHeight - 25) / 6`, less the cell's `p-0.5`. The default 300 gives 42.3dp; `MonthCalendar` passes 340 for 49. A calendar with a custom day has to draw its own selection and size its own rows. It is also wrapped in the library's own `Pressable` with a hardcoded `accessibilityLabel` of the day number and no prop to override it, so a richer label has to sit on a node inside that wrapper — which makes every day **two** TalkBack stops. Measured on the device: both nodes are focusable with identical bounds.

Three platform gotchas the browser hides, all measured on device and recorded in DESIGN.md:

- A `TextInput` needs **`pl-4 pr-4` rather than `px-4`** — Android drops `padding-inline` on text inputs.
- The native CSS compiler resolves **`1rem` to 14, not 16**, so every rem-based utility renders at 87.5% of what the browser shows.
- **`leading-*` does nothing on native.** It arrives as a `calc()`, which that compiler discards, so line height comes from a `style` prop. Anything that has to line up with a class-sized box needs both sides as literals from one constant — see `components/ui/Checkbox.tsx`.
- **`pointerEvents` needs `box-none` from a _registered_ style, and nothing else works on both targets.** All three wrong ways were tried, and each looked right on one platform:
  - the **prop** is deprecated in this React Native version and logs a warning per render;
  - `box-none` in an **inline** style: react-native-web writes it straight into the style attribute, where `pointer-events: box-none` is not CSS and the browser drops the declaration — a full-screen container then swallows every tap on the page (measured: the day view's entries became unclickable);
  - `none` in an inline style: valid CSS, and a child _can_ opt back in with `auto` on the web — but in React Native `none` excludes the whole subtree, so the floating action could not be pressed at all on the device.
    Registered via `StyleSheet.create`, react-native-web's compiler expands `box-none` into `pointer-events: none` on the element plus `auto` on its children, which is exactly the native meaning. See `components/ui/Screen.tsx`.
- **A shape's radius travels through `className`, not through a `style` function.** The floating action set `width`/`height`/`borderRadius` in a Pressable's `style` callback and rendered a **square on the device** while the browser drew a circle. Arbitrary pixel values in the class list (`h-[56px] w-[56px] rounded-[28px]`) are the path every other shape here takes; `rounded-full` is not an option, because Tailwind 4 emits it as a `calc()` and the native compiler discards those, and `h-14` is 3.5rem, which resolves to 49 rather than 56. The mechanism behind the original failure is not established — treat this as the working path rather than as an explanation.
- **A `TextInput` narrower than its content wants needs `minWidth: 0`.** On the web it is an `<input>`, whose intrinsic width is about twenty characters, and `flex-1` alone cannot shrink past it. Measured: a 128dp field rendered a 174dp input, so the row overflowed and the unit landed on the buttons beside it.
- **A real keyboard fires one change per key, and `fill("")` fires one.** Deleting "10:48" on the device takes the field through "10:4", "10:", "1" and then "", and a handler that reacts to an unparseable value on every one of those behaves nothing like the same handler under Playwright's `fill`, which jumps straight to empty. Measured: clearing DESDE wiped the walk's duration on the phone and preserved it in the suite, because the wipe happened on the intermediate values and the final empty string was the one case the code got right. **Treat "does not parse yet" as mid-typing, not as an error**, and delete character by character in the test (`keyboard.press("Backspace")` in a loop) whenever a field reacts as it is typed.
- **A focused `TextInput` on Android ignores a value the JS layer rewrites.** A live mask that inserted the colon into a time as the digits arrived was written, tested and removed: typing `9000` left `9000` on screen while state held `90:00`. The browser applies the correction, so it worked on web and in the e2e suite and not on the phone. **Normalise on blur**, which the platform does honour — and remember that dismissing the keyboard with Back does _not_ blur, so the correction lands when another field takes focus.
- **A bottom sheet must consume the keyboard inset itself.** A `Modal` sits outside the tree `Screen` pads, and under edge-to-edge Android does not resize the window — so a bottom-anchored panel stays where it is and the keyboard covers it. Measured: the walk sheet showed its title and two field labels, with the fields, the steppers, the note and **Guardar** all behind the keyboard. `components/ui/Sheet.tsx` is the fix and the only other place window insets are consumed.
- **A `Pressable` must never take a callback `style`.** Given both a `className` and a `style={(state) => …}`, native drops the callback **entirely** — measured on device: the floating action rendered 24×24dp, the size of its own icon, because its width, height and radius all travelled that way, and `Cerrar sesión` sat at 36dp while asking for 48 in code. A plain object `style` survives alongside a `className`; only the callback form is dropped, and nothing warns. Every one of the eighteen sites looked right in the browser, which honours the callback. **Plain object for the numbers, `active:opacity-70` in the class list for the press** — `react-native-css` supports the `active:` variant on native. `components/__tests__/function-styles.test.ts` fails on any `style={(`.
- **Touch targets come from `TOUCH_TARGET` in `tokens.ts`, never from `min-h-12`.** That class is 3rem, so it silently held every control at 42dp while reading as 48 in the source. An arbitrary value (`min-h-[48px]`) does land on native and is the escape hatch for a third party's own pressables, where a `style` prop cannot reach.

The web target hides all three, so **a change that has to hold on the device is verified on the device**, with a screenshot (`adb exec-out screencap -p`) rather than by eye in the browser.

**And the three tools that lie while you measure on it.** Each one cost an attempt, and all three fail the same way: not with an error, but by handing back something plausible.

- **`uiautomator dump` cannot work while the app is animating.** It needs an idle window, and a walk in progress animates its sweep forever — so during a walk the command simply does not work. It fails with exit 1 and no message, and **if you have redirected that away, `cat` of the target path returns whatever dump was left on the phone last time.** Measured: it produced a screen dated three weeks earlier, with a measure in a wording three versions old, and the defect it appeared to show did not exist. While anything moves, `adb exec-out screencap -p` is the only source. A dump taken mid-animation also returns **bounds with the bottom above the top** (`[60,1770][426,1620]`), which reads as a laid-out element and is not one.
- **`qlmanage -t -s N` bounds the LARGER dimension, not the width.** A phone recording is portrait, so `-s 1220` on a 1220×2656 video yields frames **560 px wide**, and every coordinate taken from the device points somewhere else. Measured: four frames of a goal bar all read as "100% empty track" because the crop was sampling the margin. Scale device coordinates by `frame_width / 1220` before cropping.
- **A tap is swallowed whenever the screen has slept between commands**, which it does during any `sleep` longer than the display timeout. The first tap wakes the device and is consumed. Spend it deliberately: `KEYCODE_WAKEUP`, then a tap on empty space, then the real one. Never a double tap on the same control to force it through — on a toggle like the walk button that stops the walk and starts a new one.

**Measuring an animation needs a recording, not a burst of screenshots.** `adb exec-out screencap -p` takes about half a second, so it cannot sample anything shorter than a couple of seconds. `adb shell screenrecord --time-limit N --bit-rate 12000000` captures at the display's own rate; pull it and cut frames out with `avconvert --start T --duration 0.05` plus `qlmanage -t`. There is **no `ffmpeg` on this machine**, so each frame costs the better part of a minute — bracket the moment coarsely first and then bisect, rather than sampling a whole clip. Pixel values come out of `sips -s format bmp`, which Python can parse with no dependencies.

**A measurement on the device is worth the trouble, and this is what it bought once:** the goal bar's ground wipe was reported as instant twice. The frames said it ran 710 ms against the 700 in the source, matched its easing curve to within a point, and sat at **53% of the bar at the halfway point in time where the previous curve had measured 95%** — which is the whole difference between a jump and a journey, and is not a thing anybody can see by watching.

## Tests

**The day view's specs used to assume a working day, and they do not any more.** Ten of them failed before about 09:00: they fill real clock times — 08:30, 09:15, 10:45 — and the entry sheet refuses a time in the future, correctly, so a red suite at 01:00 said nothing about the code and every failure read "¿Todavía no has vuelto?". **The fix was the day, not the time**: a fixed morning hour has already happened on _yesterday_, whatever hour the suite runs at, and the diary can be written on a past day. Tests that need a specific clock time now press ‹ first; the two that are about today derive their times from a "now" they own. Measured: the whole suite green at 01:00.

They live in the nine `e2e/home-*.spec.ts` files, and the rule above is written out once at the top of **`e2e/home-helpers.ts`**, which is where a tenth of them should read it.

Keep it that way. A new test that types a fixed morning time onto today is a test that fails half the day.

**«Hay un error» no distingue nada, y durante catorce versiones nadie lo notó.** Cuatro pruebas de `home-retry.spec.ts` afirmaban que una lectura fallida deja un error en pantalla, variando quién la pedía (Reintentar, ‹, ›) y qué mitad fallaba primero. Las cuatro nacieron de defectos reales. Y las cuatro eran insensibles al código que vigilaban: medido el 03-11-2026 sustituyendo toda la regla de precedencia por `{ asked: false, keep: true }` y pasando la suite, mueren tres pruebas —ninguna de ellas— porque **ambas ramas de esa regla terminan con un error en pantalla** y ninguna miraba cuál. Hasta ese día la suite entera tenía una sola referencia a `home-log-note`, y era sobre el estilo. **Afirma qué dice el error, no que lo hay**: `lib/failures.ts` da una frase distinta por acción (`leer el día`, `leer la ficha`), que es lo único que separa las ramas. Las cuatro son hoy una, `keeps a failed day failed across a retry and a step back`.

**El gesto de tirón no se puede probar aquí, y la suite no debe fingir que sí.** `RefreshControl` de react-native-web descarta `onRefresh` y pinta un `View` pelado — leído en `node_modules`, no supuesto — así que en el target web el gesto no existe y `onRefresh` no se llama nunca. Lo único comprobable es que el control está montado donde toca, que es lo que hace `offers the pull-to-refresh on the diary and nowhere else`. Que el gesto muestre el error de una lectura fallida es una afirmación que solo el dispositivo puede verificar.

**Playwright's clock is not the way out**, and both halves were measured here: `page.clock.setFixedTime` stops Reanimated dead — the button's status animation reads its progress from `Date.now()` and never finishes, so Playwright waits forever for a control that never stops moving — and `page.clock.install` + `resume` patches the timers the app captures at module load, after which the day view never renders at all. The fix is to derive every time in that file from a "now" the test owns, and to press ‹ where a fixed hour is needed. A spec that has to be on today and needs time behind it (a walk typed as two times reaching back from now) skips itself in the hour after midnight instead of failing.

**A git worktree starts without `.env`, and the failure names something else.** `.env` is gitignored, so a worktree the desktop app creates under `.claude/worktrees/` does not have one. Metro still boots and still bundles — `Web Bundled 192ms` — and then answers every request with HTTP 500 and `Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_KEY` in a loop, so Playwright sits on `webServer` until its 180 s timeout and reports a server that would not start. Timing it rather than reading its log leads straight to raising that timeout. Symlink the main checkout's `.env` into the worktree.

**Jest's ignore list used to swallow such a worktree whole.** `testPathIgnorePatterns` carried a bare `/.claude/`, which matches the worktree's own path, so `pnpm test` there found 0 of 589 tests and exited 1 — reading as a broken test setup rather than as a path rule. It is now anchored, `<rootDir>/.claude/`, which still ignores a `.claude` directory inside the project from either side.

**The e2e suite needs Node 22 or newer.** `@supabase/supabase-js` reaches for a native `WebSocket`, and on Node 20 every spec fails in `e2e/auth.ts` before the browser opens: "Node.js detected but native WebSocket not found." This project's default is 24; a shell that lands on 20 produces a total failure that looks nothing like a version problem. `node -v` is the first thing to check when the whole suite dies in the helper.

**`.nvmrc` is what makes that version a fact rather than a shell state.** It exists because the floor above was written down and still depended on whichever Node the terminal happened to open with — `nvm use` in the project root is now the answer, and the number in it is a security patch, not a preference. It moves when a Node release fixes something, and the reason goes in the commit message. Keep it on an LTS line: 24.22.1 closes the 21 October 2026 advisory, whose worst item is an out-of-bounds write in the Brotli decoder (CVE-2026-111497, remote code execution from a crafted compressed stream).

**The worker count is capped by the number of e2e Supabase accounts, and that coupling is the whole design.** `resetE2EPets()` deletes every pet its account owns, and `onboarding.spec.ts` needs its account to have no pets at all — both server-side, so no amount of browser-context isolation reaches either, and per-context active-pet state in `lib/pet.tsx` removes only one of the two blockers. `e2e/accounts.ts` holds the allow-list and `playwright.config.ts` caps `workers` on it. The addresses stay an **exact** allow-list, never a prefix or a pattern: it is the only thing between a mistyped `.env` and a real user's records.

**Asking for a worker count and not asking are handled differently, and the difference is the whole safety argument.** An explicit `E2E_WORKERS` is honoured or **refused**, never quietly lowered — two workers sharing one account reintroduce exactly that race, and it surfaces as tests failing on missing elements in specs that have nothing to do with it. The **default is `defaultWorkers(accounts, os.availableParallelism())`** — the lowest of one worker per account, one per two logical processors, and `ESTABLISHED_WORKERS` — and it prints one line naming the number and both ceilings: a checkout holding one set of credentials, or a runner with two threads, runs in series and passes rather than failing at config load over a number nobody chose. **The machine is the second ceiling because of the frame-timing tests**, not because of the clock: a worker that is not getting real CPU reports a frame that moved because the box was busy. It is unit-tested in `e2e/__tests__/accounts.test.ts`, which is also why Jest's ignore list names only `e2e/*.spec.ts` and Playwright's `testMatch` names only `*.spec.ts` — the two runners share that directory now, and each has to claim its own half or it collects the other's files and dies on them. Degrading an explicit request would hide a race; degrading a default hides nothing, because there was no intent to contradict. Note which side a change lands on before touching that block.

**More workers alone buys almost nothing — `fullyParallel` is the half that pays.** A file never spans workers, so one oversized file floors the whole suite: `home.spec.ts` was 128 of the 238 tests and 11 of the 17 minutes, and distributing by file alone left the suite at eleven minutes whether there were two workers or eight. Splitting inside a file is safe here only because every spec seeds in `beforeEach` and the only `beforeAll` any of them has is the read-only `eventsTableExists()` probe; `notes.spec.ts`'s module-level `petId` is set per test. The config ties the two together — `fullyParallel: workers > 1` — so neither is turned on without the other.

**`home.spec.ts` was split on 30-10-2026 into nine `home-*.spec.ts` files**, by subject rather than by size, with the 29 helpers they share in `e2e/home-helpers.ts` — `add` alone was used by 79 of the 128 tests, so that module was not a matter of taste. **The fixtures there are plain functions and each file writes its own three hooks**, rather than importing something that registers them: the hook then belongs to the file it is read in, which is the property the paragraph above depends on. Watch for the same thing happening again — the next file to reach a couple of hundred tests becomes the new floor, and the number to beat is whatever the largest one costs in series.

**Measured on 2026-10-29, two workers against one: 16.5 min → 8.6, 9.2 and 9.4 over three runs**, a mean of about 9.1 and a 45% saving, against a theoretical floor of 8.3. **Zero failures in all three, and `retries` is unset**, so those are first-attempt passes — including the 17 tests that sample animation frames, which were the thing most likely to break under contention. Two workers is established; **four was measured on 03-11-2026 and rejected.**

**What four workers bought and what they cost.** Four accounts on this 12-processor Mac ran the suite in **4.3, 4.4, 4.4, 4.8, 5.2 and 4.9 minutes** against 7.3 on two — a 40% saving, and the theoretical floor. **Two of those six runs failed, in two different tests, on the first attempt** (`retries` is unset). Two workers have not failed here in nine runs across two days. So the ceiling stays at two, `E2E_WORKERS=4` remains available for anybody willing to rerun, and the speed is there to collect once the suite earns it.

**And on 16-12-2026 two workers failed twice in a row, which that paragraph said had not happened in nine runs.** Measured on the branch that added the weight history: first run 1 failure (`home-offline › shakes the control when a start cannot be saved`), second run 3 (`health › will not save a clinic nobody changed`, `home-close › says the championship day…`, `home-log › shows the day, the goal and a way to log each kind`) — **different tests each time, and all five pass in isolation.** The same suite then ran **clean at `E2E_WORKERS=1`: 286 passed, 1 skipped, 20.6 min**, which is what says the failures were contention and not the code.

Two things follow. The suite has grown from 273 tests to 286 since the nine-run claim was measured, so **two workers is no longer the established floor it was** — the number to re-establish, if anybody wants it, is the same one as before: can it run ten times at two without a first-attempt failure. And **only one of the five was a frame-timing test**, so the shape to watch is still the second one that paragraph names — a page that simply did not paint in 5 s — and it can land anywhere.

**Neither failure was one of the 17 that sample animation frames.** That is the thing this file told you to watch, and it is not enough. The two that broke are a different pair of shapes, and the second is the one to worry about:

- **A test that has to win a race.** `pets › sin mascotas la pestaña vuelve a llamarse Perfil` plants a cached pet name and checks the ghost appears in the tab and then goes; its own docblock says the ghost "lasts only as long as Supabase takes to answer that there are no pets". On a busy box that window closed before Playwright could look. It now holds the list read open with `page.route`, which turns the race into an interval — a fix that was right at any worker count.
- **A page that simply did not paint in time.** `treatments › filters by kind` has one `toBeVisible`, the list straight after `goto`. No design flaw: 5 s stopped being enough while Metro and three other browsers wanted the same cores. **That shape can land on almost any test in the suite**, which is why the answer was a lower ceiling and not another fix.

Before raising it again, the thing to establish is not the clock — the clock is already known — but whether the suite can run ten times at four workers without a first-attempt failure.

**One run of the three reported 3 skipped where the other two reported 1, and the probe is the likely cause after all.** The note here used to call it unexplained and rule the probe out, on the grounds that a failing `!ready` probe for `0006_events_weights_treatments.sql` "would take dozens of tests with it rather than two". **That reasoning does not hold:** `beforeAll` runs once per worker _per file_, so a probe that fails in one worker takes only that worker's share of that one file's guarded tests — and outside the day view those shares are tiny (`settings.spec.ts` guards 1 test, `pets.spec.ts` 3), and the day view itself was still one file on the day of that run. Two extra skips is exactly the size of that accident. And the probe was returning `false` on **any** error, a network blip or an auth rate limit included, which is now measured: on 2026-11-03 `e2e/home-return.spec.ts` gave 8 skipped / 7 passed — every guarded test in the file — and then, run again immediately with nothing changed, 15 passed / 0 skipped. The probe no longer does that — only `PGRST205` / `42P01` answers `false`, anything else retries once and then throws — so a repeat of this anomaly is now a red suite with a reason in it rather than a count nobody can reconstruct. Which file took the two extra skips in that run still cannot be recovered, because it used `--reporter=line`, which prints a line per test and does not say which were skipped — **the default `list` reporter marks them with a `-`, so plain `pnpm test:e2e` would have named them.** Do not pass `--reporter=line` when a skip count is part of what is being measured. The suite's only other conditional skip is a midnight guard anchored at 00:01 — the inline ones and `tickMoments()` alike — and the run was mid-afternoon.

**Two things about parallelism that have not been measured, and should be before the worker count goes up.** **17 tests sample animation frames or durations** (`barFrames`, `toneFrames`, `cutFrames`, `shakeTranslation`, `widthInFlight`, `movedAtAll`, `neverCloses` — all in `e2e/home-helpers.ts`, used from `home-goal-bar`, `home-goal-tiers`, `home-close`, `home-offline` and `home-return`); workers competing for CPU is exactly the contention that moves a frame, and the failure would be intermittent rather than flat. The split spread them over five files, which means more of them can now run at the same time than ever did before. And **every worker shares one `webServer`** — the same Metro process the paragraph below is about.

**There is no CI here yet, and three things will bite whoever adds one.** None of them is caused by the worker count; the first two are true at one worker and were simply never load-bearing while the suite only ran on this Mac.

- **The accounts are global, so two pipelines running the suite at once corrupt each other.** `resetE2EPets()` deletes every pet of its account, and nothing scopes that to a run. Serialize the e2e job — a GitHub Actions `concurrency` group that does **not** cancel in-progress runs — or give each pipeline its own pair of accounts. Cancelling instead of queueing is the wrong setting: a cancelled run may already have deleted the other's seeds.
- **The 8 GB heap is a request, not a reservation.** On a runner with less physical RAM the kernel kills the process rather than V8 raising, and the suite reports a `webServer` that would not start — a failure that names nothing about memory, same as the one that caused the lid.
- **The frame-timing tests are the ones to watch on new hardware.** Two workers hold on this machine (12 logical cores); a shared runner is a different contention profile, and the failure would be intermittent, which is the kind that gets rerun rather than read.

Whoever adds CI updates the README row for it — the table at the foot of this file already has the line.

**Playwright's dev server runs with an 8 GB heap, and that is a lid on a problem nobody has measured.** `playwright.config.ts` passes `--max-old-space-size=8192` through `webServer.env` because `pnpm web` is Metro inside a Node process, and on the default heap the suite died three times in the same place — `e2e/notes.spec.ts` — taking the server with it, so every spec after it failed with `ERR_CONNECTION_REFUSED` and nothing in the output mentioned memory. Whether Metro leaks or 600 tests against one long-lived server simply accumulate is **not established**. If it dies there again, raising the lid a second time is the wrong move.

**The Expo web dev server dies during long runs.** Three times in one session a suite failed in bulk with `net::ERR_CONNECTION_REFUSED at http://localhost:8081/` — nothing to do with the code under test. A mass failure whose first error is that one is a dead server: `pkill -f "expo start"`, then run again. **Those three were never diagnosed**, and the memory note above is now the first thing to suspect — the same symptom, with a cause that was measured the second time it happened. A dead server found today is worth one look at whether it died hungry before it is written off as the dev server being the dev server.

## Documentation maintenance

Update README.md whenever you touch one of these:

| If you change…                         | Update…                                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| `package.json` scripts                 | README (Scripts)                                                                 |
| `package.json` dependencies (versions) | README (Stack tecnológico)                                                       |
| `supabase/migrations/`                 | README (Arquitectura), `docs/supabase-setup.md` if the setup flow itself changes |
| `.env.example`                         | README (Secretos)                                                                |
| Adding `eas.json` / a real CI workflow | README (Compilación de producción / CI/CD)                                       |
| Any user-visible feature or bugfix     | `CHANGELOG.md`, in the branch's release commit, with the `package.json` bump     |
