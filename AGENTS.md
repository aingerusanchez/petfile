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
- **Running the dev build or building an APK on this Mac** — `pnpm android` needs the phone on the same WiFi (`pnpm android:usb` works on the cable alone), the toolchain needs JDK 17, and `prebuild` keeps old identity values and deletes `local.properties` — is written up in the `android-device` skill. Read it before the first `pnpm android` of a session.
- **Delete the pre-MVP paragraph at the top of `CHANGELOG.md` when the version reaches `v1.0.0`.** It explains a rule that stops existing at that moment, and the file carries an HTML comment saying so. The app's renderer skips those comments, so notes to editors can live in the file without reaching a reader.
- **Every feature and every bugfix gets a version, and `CHANGELOG.md` is where they are written down.** **One release commit per version** (`chore(release): vX.Y.Z`) carries that version's `package.json` bump and its whole changelog entry together; the feature and fix commits around it leave both alone. **A branch usually carries one**, because one merge is usually one version — but a branch long enough to ship twice carries two, and the rule that matters is that neither of them is split, not that there is only ever one. `feat/goal-bar-motion` did exactly that: v0.14.0 for the sweep and the four-beat close, v0.15.0 for the tiers. Nothing is lost by it — both entries exist, `versionCode` stays monotonic, and each release commit still says in one place what that build contains. **Do not go back and merge two of them into one**: the second version was a real build and collapsing it would erase a number somebody's phone may be running. What is never allowed is deferring the bump or the entry past the branch — a merged branch without its version is a build nobody can tell apart from the last. The changelog is the one place that says what a build on somebody's phone actually contains. Keep the voice of the other docs: say what changed and why it was wrong, not "fixed a bug". Versions recorded in retrospect say so.
- **Pre-MVP the version is `0.x`, and it is never decreased** — Android refuses a downgrade and only an uninstall gets past it. The one number to bump is in `package.json`; `app.config.js` derives `versionCode` and the commit hash shown in the footer. **Bump before building a release APK.** The mechanics, and why Metro may keep showing the old identity, are in the `release` skill.

## Secrets

- `.env` is gitignored and is filled in **by the user only**. No agent may `cat`, `Read`, `grep`, `echo`, or otherwise print its contents, and no key value may ever appear in a commit, a log, a test fixture, or the conversation. Agents needing the values run the process that reads `.env` — they do not read it themselves.
- `.env.example` is committed with placeholders only.
- **`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` are not secrets.** Every `EXPO_PUBLIC_*` variable is inlined into the client bundle and is extractable by anyone with the app. The anon/publishable key is a public identifier; data is protected by the RLS policies in `supabase/migrations/`, not by hiding it.
- **Actual secrets, which never enter the repo or any agent's context:** the Supabase `service_role` key (unused in v0 — the app must never reference it) and the Google OAuth **client secret**, which is pasted directly into the Supabase dashboard so that Supabase performs the token exchange server-side.
- The pre-commit hook (`.githooks/pre-commit`) also **formats what is being staged** with Prettier and re-stages it, so class order and code style are decided once rather than churning between editors. One sharp edge: a partially staged file (`git add -p`) gets the rest of its working copy staged too, because Prettier rewrites whole files. The hook blocks committing `.env` (or any `.env*` other than `.env.example`) and content shaped like a secret (`service_role` assignments, Supabase JWTs, `sb_secret_...`, `GOCSPX-...`). `pnpm install` wires it via the `prepare` script (`git config core.hooksPath .githooks`). Never bypass it with `--no-verify`.

  **It also regenerates `lib/changelog.generated.ts` whenever `CHANGELOG.md` is staged**, after the formatting and never before. `scripts/changelog.mjs` turns the changelog into a module and a test fails when the two drift; Prettier rewrites the source _during_ the commit (`*x*` becomes `_x_`), after `pnpm test` has passed, so the release commit for v0.28.0 landed with a module that no longer matched and a red test nobody saw. The hook closes that itself now — there is nothing to remember to run.

- For future EAS builds, secrets go in EAS environment variables (encrypted server-side), never in the repo.

## Commands

Every script is in `package.json`. The one thing it does not say: `pnpm start` then `a` attaches to an already-installed dev build without recompiling. Google sign-in needs a dev build, never Expo Go.

## Linting

`eslint.config.js` extends `eslint-config-expo/flat` and adds the rules that matter here, including the `Text`, `@supabase/supabase-js` and no-`any` invariants stated above.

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

## Specs and plans

Specs go in `docs/specs/AAAA-MM-DD-tema-design.md` and plans in `docs/plans/AAAA-MM-DD-tema.md`.

Pending work lives in Linear (team `PET`). **A ticket's «Por decidir» section is the script for its spec interview**: when development of a ticket starts, ask the user those questions before writing the spec or any code. Move each answer to the ticket's «Decidido» section, with its date. Anything under «Pistas» is a guess nobody has tested: check it before building on it.

## Architecture

All database access goes through `lib/supabase.ts`; screens never import `@supabase/supabase-js` directly. The one legitimate exception lives outside app code: `e2e/auth.ts` builds its own client to seed the Playwright session and reset test data. Pet creation is atomic via a `security definer` Postgres function (`create_pet_with_owner`) that writes both the `pets` row and its `pet_owners` membership in one transaction, so a pet can never exist without an owner.

**The sharing model, the photo Storage policies and the migration history behind them (`0007`–`0015`) are written up in `supabase/AGENTS.md`** — read it before touching `supabase/migrations/`, an RLS or Storage policy, or `lib/photos.ts`. Three rules that hold everywhere:

- **Every write to `pet_owners` goes through a `security definer` function** (`create_pet_with_owner`, `grant_pet_access`, `revoke_pet_access`); the table's own policies permit none, because an `UPDATE` policy would let a sitter raise their own role. Four roles — `owner`, `tutor`, `sitter`, `relative` — plus an `expires_at` an `owner` may never have. `pet_role(pet_id)` returns the effective role with the expiry already discounted, so nothing else compares `expires_at` to `now()`.
- **`pets.photo_url` holds an object path, not a URL.** The `pet-photos` bucket is private; `lib/photos.ts` signs a one-hour URL at render time.
- **There is no `0014`, and one was written, applied and removed on 16-12-2026 — do not propose it again.** It refused a second open walk and broke the primary action whenever a stop sat in the offline queue; the reasons, and the one road not explored, are in `supabase/AGENTS.md`.

**The pet's photo is framed by the app, not by the OS.** `expo-image-picker` runs with `allowsEditing: false` so the whole image arrives, `components/ui/AvatarEditor.tsx` frames it against the circle it will appear in, and `lib/framing.ts` turns the stage geometry into a crop rectangle that `expo-image-manipulator` applies. The maths is in `lib/` and unit-tested for one reason: a wrong crop rectangle does not throw, it cuts the dog's ear off or asks for a pixel past the image's edge, which the native manipulator rejects outright. **`expo-image-manipulator` is a native module** — after pulling this change, a dev build has to be recompiled (`pnpm android`), not just reloaded.

**`prettier-plugin-tailwindcss` will break a class string that carries its own separator.** It sorts the classes inside a quoted string and trims it, so `` `text-primary${on ? " font-bold" : ""}` `` becomes `` `text-primary${on ? "font-bold" : ""}` `` — which compiles to `text-primaryfont-bold` the moment the condition is true. It happened to the chip and the checkbox on the commit that added the plugin, silently. **Keep the separator in the template literal, never inside the quotes** (`` `...primary ${on ? "font-bold" : ""}` ``); a trailing space in a class list costs nothing. `components/__tests__/class-strings.test.ts` fails on any ``className={`…x${`` with no space before the interpolation, so this cannot come back unnoticed.

**Installing a release APK on the phone, and measuring on it with `adb`, are in the `android-device` skill** (`.claude/skills/android-device/SKILL.md`). The fact to carry everywhere: reinstalling over an existing install just works (the debug keystore is a fixed file), so do not uninstall first — only a deliberate version _decrease_ needs that.

**Display preferences live on the device, not in the row.** `lib/settings.tsx` keeps the time and duration formats in `AsyncStorage`: the household is two tutors with a phone each, so how the app _reads_ belongs to the person holding it, while what it _stores_ stays in Postgres. Times are still instants and durations still minutes — the formatters take the format as a parameter so `lib/` stays pure, and every call site says which side it is on. **The reading side follows the preference; the typing side never does** — a number pad cannot express a meridiem, so the two time fields always take 24-hour digits and Ajustes says so under the option.

**One validator, two forms.** `validatePetDraft` takes `PetDraft | PetEdit` and both the registration and profile screens call it; the mixed-breed coupling (`isMixedShown`, `withMixed`) lives in `lib/pets.ts` for the same reason. The two screens duplicate their _layout_ deliberately — extracting a shared form is a pending job — but anything that would be a bug if it drifted is in `lib/` and unit-tested.

Dates cross the app/database boundary in exactly one format: **ISO `YYYY-MM-DD`**, because `pets.birth_date` is a Postgres `date` and the RPC casts with `::date`, where Postgres's DateStyle makes a `DD/MM/AAAA` string ambiguous. The UI shows and collects the Spanish locale's `DD/MM/AAAA`; `lib/dates.ts` converts at the edge and is the only place that builds or parses a date string. An approximate birth date stores the 1st of the month with `birth_date_approximate = true` — **anything computing a due date must read that flag**, because the day is a placeholder, not data.

Shared UI lives in `components/ui/`, never in `app/` — `app/` holds routes. Three invariants come with it: **window insets are consumed only in `Screen`, `Sheet` and `ToastProvider`** — the two page-level containers and the toast that floats over both — and no screen reaches for `useSafeAreaInsets()` on its own. `Screen` keeps the primary action clear of the Android navigation bar; `Sheet` keeps a panel clear of the keyboard, which a `Modal` cannot inherit from `Screen`, **a colour needed by a React Native prop comes from `components/ui/tokens.ts`**, never a retyped hex literal, and **`Text` is imported from `components/ui`, never from `react-native`** — that wrapper is the only thing applying the typeface on native, where a bare `<Text>` falls back to Roboto (`grep -rnE '\bText\b' app components | grep 'from "react-native"'` should return nothing outside `components/ui/Text.tsx` — the word boundaries keep `TextInput` out). `global.css`'s `@theme` block stays the source of truth for anything a `className` can reach.

**`react-native-ui-datepicker` has five traps** — it hands a day an _instant_, its header arrows change the month silently and take their colour from the phone, its cell padding eats the touch target, and a custom `Day` drops every `classNames` entry — written up in `components/ui/AGENTS.md`. Read it before touching `calendar.ts`, `DateField` or `MonthCalendar`.

**The platform gotchas the browser hides** — Android `TextInput` padding, `1rem` resolving to 14, `leading-*`, `pointerEvents`, radii, `Pressable` style callbacks, keyboard and focus behaviour, touch targets — are in `components/AGENTS.md`, which loads when working under `components/` or `app/`. Read it before writing UI code anywhere else.
The web target hides every one of them, so **a change that has to hold on the device is verified on the device**, with a screenshot (`adb exec-out screencap -p`) rather than by eye in the browser.

**Measuring on the device — screenshots, recordings, frame timing, and the three tools that hand back something plausible instead of failing — is in the `android-device` skill.**

## Tests

The e2e suite's rules, its worker/account coupling and every measured flake are written up in `e2e/AGENTS.md` — read it before writing a spec or changing `playwright.config.ts`. When the whole suite fails at once, check these first:

- **Node 22 or newer** (`nvm use`; `.nvmrc` pins it). On Node 20 every spec dies in `e2e/auth.ts` with "native WebSocket not found".
- **A git worktree has no `.env`.** Metro bundles and then answers HTTP 500, and Playwright reports a `webServer` timeout. Symlink the main checkout's `.env`.
- **Mass `net::ERR_CONNECTION_REFUSED at http://localhost:8081/` is a dead dev server**, not the code: `pkill -f "expo start"` and run again.
- **Never type a fixed morning time onto today** in a day-view spec — press ‹ first (the rule is at the top of `e2e/home-helpers.ts`).
- **A failure that passes in isolation is contention until proven otherwise.** `E2E_WORKERS` is capped by the e2e accounts; rerun at `E2E_WORKERS=1` before treating it as a defect.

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
