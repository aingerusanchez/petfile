/**
 * The dedicated throwaway Supabase accounts each Playwright worker signs in
 * with, one per worker, in worker order.
 *
 * Both halves live here so the config and the workers can never disagree about
 * how many accounts exist: `playwright.config.ts` caps the worker count on this
 * list, and `e2e/auth.ts` picks its own entry out of it.
 *
 * **A worker owns its account, which is why the guests below are a separate
 * list and not two more entries here.** `resetE2EPets()` deletes every pet its
 * account owns, so an account that one worker uses as the invitee of a sharing
 * test cannot also be another worker's own — the reset would delete the seed
 * mid-test, and it would surface as failures in specs that have nothing to do
 * with sharing. The separation is the whole safety argument; a guest promoted
 * back into this list by somebody tidying up reintroduces exactly that race.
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
];

/**
 * The accounts a sharing test invites, one per worker, in worker order.
 *
 * **Everything `compartir la ficha` describes happens between two people**, so
 * a test that proves a sitter cannot write the health history needs a second
 * signed-in user. The role is not a property of the account — it lives in the
 * `pet_owners` row and is chosen per test by `grant_pet_access` — so one guest
 * per worker covers all four roles, and the same guest can be a sitter in one
 * test and a relative in the next. That is also what lets a test exercise a
 * role *change*, which §7 of the spec makes the same operation as extending an
 * access.
 *
 * **These were worker accounts until 03-11-2026** and were moved here rather
 * than replaced by two new ones. Four workers were measured that day and
 * rejected — two of six runs failed — so the worker ceiling is two, and four
 * workers would have needed four guests anyway. Nothing was given up.
 *
 * The addresses are the same exact allow-list as above, for the same reason.
 * A guest's account is reset too.
 */
export const E2E_GUEST_ACCOUNTS = [
  {
    expected: "odin@e2e.com",
    emailVar: "E2E_GUEST_EMAIL",
    passwordVar: "E2E_GUEST_PASSWORD",
    values: () => ({
      email: process.env.E2E_GUEST_EMAIL,
      password: process.env.E2E_GUEST_PASSWORD,
    }),
  },
  {
    expected: "freya@e2e.com",
    emailVar: "E2E_GUEST_EMAIL_2",
    passwordVar: "E2E_GUEST_PASSWORD_2",
    values: () => ({
      email: process.env.E2E_GUEST_EMAIL_2,
      password: process.env.E2E_GUEST_PASSWORD_2,
    }),
  },
];

/**
 * How many of them `.env` actually carries, counted up to the first gap.
 *
 * Only names are compared, never values, and nothing from `.env` is printed.
 */
export function configuredAccounts(): number {
  return filledUpToTheFirstGap(E2E_ACCOUNTS);
}

/**
 * How many guests `.env` carries, counted the same way.
 *
 * **It deliberately does not cap the worker count.** A checkout with no guests
 * runs the whole suite but the sharing specs: capping would put it in series
 * for no reason, and there is nothing a second worker can corrupt that a
 * missing guest protects. A worker whose guest is absent skips those specs and
 * says so, which is the `!ready` shape `eventsTableExists()` already uses.
 */
export function configuredGuests(): number {
  return filledUpToTheFirstGap(E2E_GUEST_ACCOUNTS);
}

type Account = (typeof E2E_ACCOUNTS)[number];

function filledUpToTheFirstGap(accounts: readonly Account[]): number {
  const gap = accounts.findIndex((account) => {
    const { email, password } = account.values();
    return !email || !password;
  });
  return gap === -1 ? accounts.length : gap;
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
