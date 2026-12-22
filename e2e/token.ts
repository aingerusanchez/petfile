/** What a read answers with, as far as the wait below looks at it. */
type Answer = { status: number; error: { message: string } | null };

/** Between asks, in ms: under six seconds in all. */
const WAITS = [250, 500, 1_000, 2_000, 2_000];

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Returns once the server has stopped refusing a token as issued in its future.
 *
 * **A token can be born ahead of the clock that reads it.** The auth server
 * stamps `iat` and PostgREST checks it, and twice on 22-12-2026 the first
 * request of a worker, milliseconds after signing in, was refused with «JWT
 * issued at future» on a Mac 2 ms off true time: the difference is on
 * Supabase's side. Specs with a `beforeAll` probe never showed it, because the
 * probe's retry absorbed it.
 *
 * **By the message, because the code is shared**: `PGRST303` is every claim
 * PostgREST rejects, an expired token among them. **Anything else is left
 * alone**, to be met and reported by the call it belongs to. And it asks again
 * rather than signing in again, which the rate limit would punish.
 */
export async function waitForToken(
  read: () => PromiseLike<Answer>,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    const { status, error } = await read();
    if (status !== 401 || error?.message !== "JWT issued at future") return;
    if (attempt === WAITS.length) {
      throw new Error(
        "The server still refuses a token it has just issued («JWT issued at " +
          "future») after several seconds: Supabase's auth and REST clocks " +
          "disagree.",
      );
    }
    await wait(WAITS[attempt]);
  }
}
