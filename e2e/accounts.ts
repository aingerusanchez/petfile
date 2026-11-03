/**
 * The dedicated throwaway Supabase accounts the suite signs in with, one per
 * Playwright worker, in worker order.
 *
 * Both halves live here so the config and the workers can never disagree about
 * how many accounts exist: `playwright.config.ts` caps the worker count on this
 * list, and `e2e/auth.ts` picks its own entry out of it.
 *
 * The addresses are an exact allow-list, never a pattern. `resetE2EPets` is an
 * unconditional delete of every pet the credentialed account owns, and this is
 * the only thing standing between a mistyped `.env` and a real user's records;
 * a prefix match like /@e2e\.com$/ would turn the one check that guards a
 * destructive write into a guess. Adding a third account means adding it here,
 * deliberately, as well as in `.env`.
 *
 * The credentials are read through `values()` rather than captured at import,
 * because `playwright.config.ts` imports this module before it has called
 * `dotenv.config()` — ES imports are evaluated ahead of the importing module's
 * own body, so a value read up here would always be undefined there.
 */
export const E2E_ACCOUNTS = [
  {
    expected: "loki@e2e.com",
    emailVar: "E2E_EMAIL",
    passwordVar: "E2E_PASSWORD",
    values: () => ({
      email: process.env.E2E_EMAIL,
      password: process.env.E2E_PASSWORD,
    }),
  },
  {
    expected: "thor@e2e.com",
    emailVar: "E2E_EMAIL_2",
    passwordVar: "E2E_PASSWORD_2",
    values: () => ({
      email: process.env.E2E_EMAIL_2,
      password: process.env.E2E_PASSWORD_2,
    }),
  },
  {
    expected: "odin@e2e.com",
    emailVar: "E2E_EMAIL_3",
    passwordVar: "E2E_PASSWORD_3",
    values: () => ({
      email: process.env.E2E_EMAIL_3,
      password: process.env.E2E_PASSWORD_3,
    }),
  },
  {
    expected: "freya@e2e.com",
    emailVar: "E2E_EMAIL_4",
    passwordVar: "E2E_PASSWORD_4",
    values: () => ({
      email: process.env.E2E_EMAIL_4,
      password: process.env.E2E_PASSWORD_4,
    }),
  },
];

/**
 * How many of them `.env` actually carries, counted up to the first gap.
 *
 * Only names are compared, never values, and nothing from `.env` is printed.
 */
export function configuredAccounts(): number {
  const gap = E2E_ACCOUNTS.findIndex((account) => {
    const { email, password } = account.values();
    return !email || !password;
  });
  return gap === -1 ? E2E_ACCOUNTS.length : gap;
}

/**
 * The highest worker count this suite is known to survive.
 *
 * **Measured, and the answer was not the fast one.** On 03-11-2026, with four
 * accounts on a 12-processor Mac, four workers ran the suite in 4.3–5.2 min
 * against 7.3 on two — a 40% saving, and the theoretical floor. Six runs:
 * **two of them failed, in two different tests, first attempt** (`retries` is
 * unset). Two workers have never failed here, over nine runs across two days.
 *
 * **Neither failure was one of the 17 that sample animation frames**, which is
 * the thing AGENTS.md says to watch and is not enough. One was
 * `pets › sin mascotas la pestaña vuelve a llamarse Perfil`, which has to
 * catch a cached name before the list request erases it — a race it lost once
 * the box was busy, now held open deliberately. The other was
 * `treatments › filters by kind`, whose only `toBeVisible` is the list right
 * after the page loads: no design flaw at all, just 5 s that stopped being
 * enough. That second kind can land on almost any test, which is why the
 * answer is a lower ceiling rather than another fix.
 *
 * So four stays available — `E2E_WORKERS=4` is honoured — and nobody gets it
 * by default until the suite stops losing a run in three.
 */
export const ESTABLISHED_WORKERS = 2;

/**
 * How many workers to run when nobody asked for a number.
 *
 * **Three ceilings, and the lowest wins.** The accounts are the correctness
 * one: `resetE2EPets()` deletes every pet its account owns, so two workers
 * sharing one would corrupt each other. The machine is the honesty one — a
 * worker that is not getting real CPU reports a frame that moved because the
 * box was busy, and a page that did not paint in 5 s because Metro and three
 * other browsers wanted the same cores. And `ESTABLISHED_WORKERS` is the
 * measured one, which is the only reason this is not 4 today.
 *
 * **One worker per two logical processors.** With the ceiling above it, that
 * term only ever decides a runner smaller than four threads — which is the
 * point: such a runner drops to one worker and passes, rather than thrashing
 * and reporting it as flaky tests somewhere unrelated.
 *
 * It is a floor on surprise rather than a guarantee: a container with a CPU
 * quota can still report the host's processors, depending on the runtime. An
 * explicit `E2E_WORKERS` is the answer wherever the runner knows better than
 * Node does, and it is honoured or refused, never quietly lowered.
 */
export function defaultWorkers(accounts: number, parallelism: number): number {
  return Math.max(
    1,
    Math.min(accounts, Math.floor(parallelism / 2), ESTABLISHED_WORKERS),
  );
}
