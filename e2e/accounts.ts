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
 * How many workers to run when nobody asked for a number.
 *
 * **Two ceilings, and the lower one wins.** The accounts are the correctness
 * ceiling: `resetE2EPets()` deletes every pet its account owns, so two workers
 * sharing one would corrupt each other. The machine is the honesty ceiling —
 * 17 of the day view's tests measure animation frames and durations, and a
 * worker that is not getting real CPU reports a frame that moved because the
 * box was busy, not because the code changed. That failure is intermittent,
 * which is the kind that gets rerun instead of read.
 *
 * **One worker per two logical processors**, which also leaves room for the
 * Metro server every worker shares and for the OS. A 2-core runner therefore
 * runs in series and passes, rather than thrashing and reporting it as flaky
 * tests somewhere unrelated — the same reasoning as the accounts clamp above,
 * applied to the other resource.
 *
 * It is a floor on surprise rather than a guarantee: a container with a CPU
 * quota can still report the host's processors, depending on the runtime. An
 * explicit `E2E_WORKERS` is the answer wherever the runner knows better than
 * Node does, and it is honoured or refused, never quietly lowered.
 */
export function defaultWorkers(accounts: number, parallelism: number): number {
  return Math.max(1, Math.min(accounts, Math.floor(parallelism / 2)));
}
