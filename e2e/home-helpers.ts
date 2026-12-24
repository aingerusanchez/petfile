/**
 * What the day view's specs share.
 *
 * `home.spec.ts` was 128 tests and 6,383 lines, which made it the floor of
 * the whole suite: a file never spans workers, so it ran eleven minutes in
 * series however many workers the suite had. Splitting it by subject is what
 * lets those minutes be shared out — and this is the half that could not be
 * split, because `add` alone is used by seventy-nine of those tests and
 * `widthOf` by twenty-four spread across four thousand lines.
 *
 * **The fixtures are functions, not registered hooks.** Each spec file writes
 * its own three lines of `beforeAll` / `beforeEach` / `afterAll` calling
 * these, rather than importing something that registers them: the hook then
 * plainly belongs to the file it is read in, and nothing depends on when a
 * module happened to be evaluated.
 */

import { expect, type Page } from "@playwright/test";
import { resetE2EPets, seedE2EEvents, seedE2EPet, seedSession } from "./auth";
import { colors } from "../components/ui/tokens";

/**
 * **These specs assume a working day, and that is a defect in them.**
 *
 * Many fill real clock times — 08:30, 09:15, 10:45 — and the sheet refuses an
 * entry in the future, correctly. Run at 00:20 and ten of them fail with
 * "¿Todavía no ha vuelto?", which says nothing about the code. A walk
 * typed as two times that reach back from now has the mirror problem: 45
 * minutes before 00:20 is yesterday, which the sheet also refuses, correctly.
 *
 * Playwright's clock is not the way out. `setFixedTime` stops Reanimated
 * dead — the button's status animation reads progress from `Date.now()` and
 * never finishes, so Playwright waits forever for a control that never stops
 * moving — and `install` + `resume` patches the timers the app captures at
 * module load, after which the day view never renders at all. Both were
 * measured here.
 *
 * The fix is to derive every time in these files from a "now" the test owns,
 * and to press ‹ wherever a fixed hour is needed. A spec that has to be on
 * today and needs time behind it skips itself in the hour after midnight
 * instead of failing.
 */

/** The goal every day-view spec seeds, in minutes. */
export const DAY_VIEW_GOAL_MINUTES = 60;

/** One pet with a goal, on an account emptied first. A `beforeEach`. */
export async function seedDayViewPet() {
  await resetE2EPets();
  await seedE2EPet({ exercise_goal_minutes: DAY_VIEW_GOAL_MINUTES });
}

/** Leaves the account at zero pets. An `afterAll`, from either end. */
export async function clearDayViewPets() {
  await resetE2EPets();
}

/**
 * The three kinds live behind the floating action now, so every add is two
 * taps. One helper rather than the pair spelled out twenty times.
 */
export async function add(page: Page, kind: string) {
  await page.getByTestId("home-add").click();
  await page.getByTestId(`home-add-${kind}`).click();
}

/**
 * Dismisses the month calendar by its scrim.
 *
 * Aimed near the bottom on purpose: the calendar is the app's one
 * top-anchored sheet, so the scrim's centre — where a plain `click()` lands —
 * is inside the panel, and the click goes to the month's own arrows instead.
 */
export async function closeCalendar(page: Page) {
  const box = await page.getByTestId("home-calendar-scrim").boundingBox();
  await page
    .getByTestId("home-calendar-scrim")
    .click({ position: { x: 8, y: (box?.height ?? 900) - 8 } });
  await expect(page.getByTestId("home-calendar")).toBeHidden();
}

/**
 * Last month's `day`th at 10:00, where any hour has already happened.
 *
 * The calendar specs below seed a month other than the current one, so the
 * dates they need exist whatever day it is today — a spec that seeded
 * "yesterday" would fall into the previous month on the 1st.
 */
export function lastMonthAt(day: number): Date {
  const at = new Date();
  at.setDate(1);
  at.setMonth(at.getMonth() - 1);
  at.setDate(day);
  at.setHours(10, 0, 0, 0);
  return at;
}

export async function openLastMonth(page: Page) {
  await page.getByTestId("home-day").click();
  await expect(page.getByTestId("home-calendar")).toBeVisible();
  await pageBackOneMonth(page);
}

/**
 * Presses ‹ once, and does not return until the grid has actually moved.
 *
 * **The wait is kept, and a check is added to it.** The sheet fades in and a
 * tap on the arrow during that fade is swallowed: the grid stays on the month
 * it opened at, and whatever the spec asserts next blames the fetch for a
 * click that never landed. Pressing until the header moves catches that —
 * measured while writing this, one press in three needed a second one.
 *
 * **Do not delete the wait and keep only the check.** That was tried, and the
 * spec went from failing about one run in fifteen to failing nine. The 600 ms
 * is not padding for the fade; it is time for the year-wide marks read to
 * land, and the reason it matters is uglier than this helper: when that read
 * answers, the library re-derives the month on screen from `date`, which never
 * left today, and **the grid snaps back to this month on its own**. Measured
 * with a probe: the press lands, the header reads «septiembre», and five
 * seconds later the calendar is on «octubre» with the navigation thrown away.
 * `waitForLoadState("networkidle")` is not a substitute either — also tried,
 * also nine.
 *
 * That snap-back is a defect in the app and not in this suite, and it is
 * written up in `docs/specs/2026-10-23-calendario-vuelve-al-mes-de-hoy.md`
 * rather than fixed here: the library folds the
 * displayed month into state built once, so it cannot simply be told to stay
 * (AGENTS.md records the measurement). Until it is decided, this helper keeps
 * the spec testing what it means to test — that paging fetches the month it
 * moved to — and does not pretend the race is gone.
 *
 * The post-press wait is deliberately longer than a frame: a press that
 * landed and is merely slow must not be pressed again, which is the one way
 * this could overshoot. A swallowed press is swallowed at once, not slowly.
 */
export async function pageBackOneMonth(page: Page) {
  await page.waitForTimeout(600);
  const header = page.getByTestId("btn-month");
  const opened = ((await header.textContent()) ?? "").trim();
  await expect(async () => {
    if (((await header.textContent()) ?? "").trim() === opened) {
      await page.getByTestId("btn-prev").click();
    }
    await expect(header).not.toHaveText(opened, { timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}

export function barIn(page: Page, label: string) {
  return page
    .getByTestId("home-calendar")
    .getByLabel(label, { exact: true })
    .first()
    .getByTestId("calendar-mark-goal");
}

export async function backgroundOf(locator: ReturnType<Page["getByTestId"]>) {
  return hexOf(
    await locator.evaluate((el) => getComputedStyle(el).backgroundColor),
  );
}

export function clockTime(moment: Date): string {
  return `${String(moment.getHours()).padStart(2, "0")}:${String(
    moment.getMinutes(),
  ).padStart(2, "0")}`;
}

/**
 * Fills DESDE and HASTA for a walk that ended at `end` and lasted `minutes`.
 *
 * Both times are computed from the one instant, so the duration the sheet
 * reads back is exactly `minutes` whichever second the minute turns on. The
 * caller owns keeping the start on the same day.
 */
export async function typeWalk(page: Page, end: Date, minutes: number) {
  await page.getByTestId("entry-to").fill(clockTime(end));
  await page
    .getByTestId("entry-from")
    .fill(clockTime(new Date(end.getTime() - minutes * 60_000)));
}

/**
 * Leaves a walk running on this device, begun at `startedAt`.
 *
 * The live walk's start cannot be edited, so a spec that needs one with time
 * behind it has to be handed it: the row is seeded and the device's own note
 * of which walk is running — the key and shape `lib/walk.ts` writes — is
 * planted before the page loads.
 *
 * Returns the row's id, for the specs that have to address that one row.
 */
export async function seedRunningWalk(
  page: Page,
  petId: string,
  startedAt: Date,
) {
  const [id] = await seedE2EEvents(petId, [
    { kind: "walk", occurredAt: startedAt },
  ]);
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    ["petfile.walk.v1", JSON.stringify({ id })] as const,
  );
  return id;
}

/**
 * The two moments these specs hang on, derived from a "now" they own.
 *
 * A recorded walk at one minute past midnight — the earliest start that is
 * still today, and always in the past — and a live walk begun two minutes ago.
 * It is `null` only in the first few minutes of the day, when the live walk
 * would be yesterday's. Anchoring on midnight rather than "two hours ago" is
 * what lets these run at 01:00 instead of skipping for the first two hours.
 */
export function tickMoments(): { earlier: Date | null; running: Date } {
  const now = new Date();
  const running = new Date(now.getTime() - 2 * 60_000);
  const earlier = new Date(now);
  earlier.setHours(0, 1, 0, 0);
  const room = running.getDate() === now.getDate() && running > earlier;
  return { earlier: room ? earlier : null, running };
}

/**
 * **A day on a past date, with its walks already written down.**
 *
 * The cuts are read off recorded minutes, so these specs need a day of
 * finished walks and no clock in the way: seeded on yesterday at fixed
 * morning hours, which have already happened whatever time the suite runs
 * at, and reached with ‹. This file's header is about why a fixed hour on
 * *today* is a test that fails half the day.
 */
export async function seedWalksYesterday(
  page: Page,
  goalMinutes: number,
  minutes: number[],
) {
  await resetE2EPets();
  const petId = await seedE2EPet({ exercise_goal_minutes: goalMinutes });
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  await seedE2EEvents(
    petId,
    minutes.map((duration, i) => {
      const at = new Date(yesterday);
      at.setHours(7 + i, 0, 0, 0);
      return {
        kind: "walk" as const,
        occurredAt: at,
        durationMinutes: duration,
      };
    }),
  );
  await seedSession(page);
  await page.goto("/");
  await page.getByTestId("home-prev-day").click();
  return petId;
}

/**
 * **The bar is two tones at once, and these read them apart.**
 *
 * The ground is the tier the day reached and the fill is the way to the next,
 * so a day on lap two (Aqua under violet) and a day past double (violet with
 * nothing over it) differ only in which element carries which colour. One
 * element each, one testID each, or the pair cannot be told apart at all.
 *
 * Reported as a hex string, because `tokens.ts` is where this file takes the
 * palette from and `getComputedStyle` answers in `rgb()`.
 */
export function hexOf(css: string): string {
  const [r, g, b] = (css.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  return `#${[r, g, b]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
}

export async function groundColour(page: Page): Promise<string> {
  return hexOf(
    await page
      .getByTestId("home-goal-ground")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  );
}

export async function fillColour(page: Page): Promise<string> {
  return colourOf(page, "home-goal-bar");
}

export async function colourOf(page: Page, id: string): Promise<string> {
  return hexOf(
    await page
      .getByTestId(id)
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  );
}

/**
 * The drawn width of one of the bar's parts, in CSS pixels.
 *
 * `boundingBox()` is no use here: Playwright calls a zero-width element
 * invisible and answers `null`, and zero width is exactly the reading that
 * tells a day sitting on a tier from a day past it.
 */
export function widthOf(page: Page, id: string): Promise<number> {
  return page
    .getByTestId(id)
    .evaluate((el) => el.getBoundingClientRect().width);
}

/**
 * `TURN_MS` in `components/ui/GoalBlock.tsx`, the length of the wipe that
 * crosses the bar at a tier.
 *
 * **Copied rather than imported**, because this spec drives the web build
 * through a browser and shares no module with it. It is provisional there
 * and so it is provisional here: a wipe that changes length changes this
 * line, and the two assertions that read it say what the number has to buy
 * rather than what it is.
 *
 * **It no longer has a ceiling.** It used to be pinned under `CLOSE_MS` by a
 * unit test, because a close armed a wipe on almost every stop and the only
 * thing keeping that flash off the screen was it finishing under the cover.
 * A close does not arm one any more — `home-close.spec.ts`'s «un cierre
 * corriente no arma un barrido debajo» is what says so, by sampling the
 * wipe's own width through a stop — so the wipe can be as long as it reads
 * well.
 */
export const TURN_MS = 700;

/**
 * Samples the bar's two tones and the wipe crossing it, on every frame for
 * `ms`, with the clock.
 *
 * **The crossing is the one thing on this bar that cannot be asserted
 * settled.** Before and after are the same picture whether the new ground was
 * substituted on one frame or wiped across the bar, so what has to be caught
 * is the middle — the wipe part-way over a bar still wearing the lap it is
 * leaving. `turn` is the wipe's own width as a share of the track, and −1 on a
 * frame where it is not mounted. The timestamps come from the page's own clock
 * rather than from Playwright's, because what is being measured is shorter
 * than a round trip.
 */
export function toneFrames(page: Page, ms: number) {
  return page.evaluate(
    ([sampleMs]) =>
      new Promise<
        {
          t: number;
          ground: string;
          fill: string;
          turn: number;
          closing: boolean;
        }[]
      >((resolve) => {
        const hex = (css: string): string => {
          const rgb = (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
          if (rgb.length < 3) return "";
          return `#${rgb
            .map((v) => v.toString(16).padStart(2, "0"))
            .join("")}`.toUpperCase();
        };
        const tone = (id: string) => {
          const el = document.querySelector(`[data-testid="${id}"]`);
          return el ? hex(getComputedStyle(el).backgroundColor) : "";
        };
        const share = (id: string) => {
          const el = document.querySelector(`[data-testid="${id}"]`);
          const track = document.querySelector(
            '[data-testid="home-goal-ground"]',
          );
          if (!el || !track) return -1;
          const width = track.getBoundingClientRect().width;
          return width === 0 ? -1 : el.getBoundingClientRect().width / width;
        };
        const frames: {
          t: number;
          ground: string;
          fill: string;
          turn: number;
          closing: boolean;
        }[] = [];
        const began = performance.now();
        const step = () => {
          frames.push({
            t: performance.now() - began,
            ground: tone("home-goal-ground"),
            fill: tone("home-goal-bar"),
            turn: share("home-goal-turn"),
            closing:
              document.querySelector('[data-testid="home-goal-close"]') !==
              null,
          });
          if (performance.now() - began >= sampleMs) {
            resolve(frames);
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [ms] as const,
  );
}

/**
 * Samples the bar on every frame for `ms`, starting now: how far right it is
 * painted, and what colour it is wearing while it is.
 *
 * **"Painted" is everything on the bar that is not the empty track**, which is
 * the only definition that survives a tier crossing: at the goal the ground
 * itself turns Aqua and carries the whole width, so a measure that looked only
 * at the fills would read a bar that had just become whole as a bar that had
 * emptied. Transparent boxes — the sweep's clips, the close overlay's
 * wrapper — contribute nothing, and neither does a ground still in the
 * track's own colour.
 *
 * **`ground` is the topmost ground actually drawn**, the real one or the lap
 * the close has reached, so the pair answers the two halves of the handover
 * in one reading: a frame whose ground has turned while the painted width is
 * still short of the bar is a bar in two minds about its tone.
 *
 * `probe` is one more element to measure on every frame — a lap of the close
 * overlay, whose own width is the only thing that says where the conversion
 * has got to once the painted width is already the whole bar. It reads −1 on
 * a frame where that element is not mounted.
 *
 * **`at` is a point on the bar, as a share of its width, and `tone` is the
 * colour painted there** — the topmost band covering it, ticks excluded. The
 * painted width is blind to anything that happens *inside* the paint, which
 * is exactly where a lapped close could drop a band and step backwards
 * without the bar getting any shorter. A point reads what an eye reads.
 *
 * The first frame is sampled before the promise yields, so a caller can check
 * it began before the press rather than after it — a sampler that started
 * late would see no drop and pass for the wrong reason.
 */
export function barFrames(page: Page, ms: number, probe = "", at = -1) {
  return page.evaluate(
    ([sampleMs, track, watched, point]) =>
      new Promise<{
        bar: number;
        frames: {
          painted: number;
          ground: string;
          probe: number;
          tone: string;
        }[];
      }>((resolve) => {
        const hex = (css: string): string => {
          const rgba = (css.match(/[\d.]+/g) ?? []).map(Number);
          if (rgba.length < 3) return "";
          if (rgba.length > 3 && rgba[3] === 0) return "";
          return `#${rgba
            .slice(0, 3)
            .map((v) => v.toString(16).padStart(2, "0"))
            .join("")}`.toUpperCase();
        };
        const sample = () => {
          const bar = document.querySelector(
            '[data-testid="home-goal-ground"]',
          );
          const seen = watched
            ? document.querySelector(`[data-testid="${watched}"]`)
            : null;
          const measured = seen ? seen.getBoundingClientRect().width : -1;
          if (!bar)
            return { painted: 0, ground: "", probe: measured, tone: "" };
          const close = document.querySelector(
            '[data-testid="home-goal-close"]',
          );
          const nodes: Element[] = [bar, ...bar.querySelectorAll("*")];
          if (close) nodes.push(...close.querySelectorAll("*"));
          const left = bar.getBoundingClientRect().left;
          const spot =
            point >= 0 ? left + point * bar.getBoundingClientRect().width : NaN;
          let painted = 0;
          let ground = "";
          let tone = "";
          for (const el of nodes) {
            const style = getComputedStyle(el);
            if (Number(style.opacity) === 0) continue;
            const painting = hex(style.backgroundColor);
            if (painting === "") continue;
            const box = el.getBoundingClientRect();
            const id = el.getAttribute("data-testid") ?? "";
            // The grounds are the only full-width layers, and the last one
            // drawn is the one the eye sees.
            if (id === "home-goal-ground" || id.endsWith("-ground")) {
              if (box.width > 0) ground = painting;
            }
            // A tick is 2 dp of furniture standing over the bands rather than
            // one of them, so it is not what is painted at a point.
            if (
              !id.endsWith("-tick") &&
              box.width > 0 &&
              box.left <= spot &&
              box.right >= spot
            ) {
              tone = painting;
            }
            if (painting === track) continue;
            painted = Math.max(painted, box.right - left);
          }
          return { painted, ground, probe: measured, tone };
        };
        const frames = [sample()];
        const began = performance.now();
        const step = () => {
          frames.push(sample());
          if (performance.now() - began >= sampleMs) {
            resolve({
              bar:
                document
                  .querySelector('[data-testid="home-goal-ground"]')
                  ?.getBoundingClientRect().width ?? 0,
              frames,
            });
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [ms, colors.surface, probe, at] as const,
  );
}

/**
 * Asserts a share of the bar is worth somewhere between `low` and `high`
 * minutes of `goal`.
 *
 * **A span of whole minutes is the only promise this suite can make.** A walk
 * seeded at `now − 31 min` is 31 minutes old until a full 60 s has passed
 * between the seeding and the measurement, and then it is 32; a cold run is
 * not bounded, and the component's own clock is refreshed only every 30 s, so
 * the close can record a minute more than the segment was painted at. One
 * minute of a two-hour goal moves the ratio by 0.0083, where
 * `toBeCloseTo(…, 2)` admits 0.005 — the class of half-the-day failure this
 * file's header is about. The 0.002 either side is for sub-pixel layout, not
 * for time.
 */
export function expectMinutes(
  share: number,
  low: number,
  high: number,
  goal: number,
) {
  expect(share).toBeGreaterThan(low / goal - 0.002);
  expect(share).toBeLessThan(high / goal + 0.002);
}

/**
 * Samples the close's own cut against the leading edge of the fill it is
 * supposed to be riding, on every frame for `ms`. Frames where either is
 * absent are skipped, so the length of the result is how long the close was
 * drawing a mark at all.
 */
export function cutFrames(page: Page, ms: number) {
  return page.evaluate(
    ([sampleMs]) =>
      new Promise<{ bar: number; frames: { cut: number; edge: number }[] }>(
        (resolve) => {
          const sample = () => {
            const bar = document.querySelector(
              '[data-testid="home-goal-ground"]',
            );
            const cut = document.querySelector(
              '[data-testid="home-goal-close-cut"]',
            );
            const fill = document.querySelector(
              '[data-testid="home-goal-close-lap-0-fill"]',
            );
            if (!bar || !cut || !fill) return null;
            const left = bar.getBoundingClientRect().left;
            const mark = cut.getBoundingClientRect();
            const edge = fill.getBoundingClientRect().right;
            return {
              cut: mark.left + mark.width / 2 - left,
              edge: edge - left,
            };
          };
          const frames: { cut: number; edge: number }[] = [];
          const began = performance.now();
          const step = () => {
            const got = sample();
            if (got !== null) frames.push(got);
            if (performance.now() - began >= sampleMs) {
              resolve({
                bar:
                  document
                    .querySelector('[data-testid="home-goal-ground"]')
                    ?.getBoundingClientRect().width ?? 0,
                frames,
              });
              return;
            }
            requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        },
      ),
    [ms] as const,
  );
}

/**
 * Resolves on the first frame where an element covers a share of the bar
 * strictly inside `(low, high)` — travelled, not arrived.
 *
 * The settled state is where the bar would be with no animation at all, so it
 * cannot tell a width that moved from one that was simply set. A reading that
 * is neither endpoint can only come from the interpolation. Polled on every
 * frame from before the press, the way `shakeTranslation` is, because the
 * close cannot be parked inside.
 */
export function widthInFlight(
  page: Page,
  id: string,
  low: number,
  high: number,
) {
  return page.waitForFunction(
    ([target, lo, hi]) => {
      const el = document.querySelector(`[data-testid="${target}"]`);
      const bar = document.querySelector('[data-testid="home-goal-ground"]');
      if (!el || !bar) return false;
      const width = bar.getBoundingClientRect().width;
      if (width === 0) return false;
      const share = el.getBoundingClientRect().width / width;
      return share > lo && share < hi;
    },
    [id, low, high] as const,
    { polling: "raf", timeout: 5_000 },
  );
}

export function neverCloses(page: Page) {
  return expect(
    page.waitForSelector('[data-testid="home-goal-close"]', {
      state: "attached",
      timeout: 2_000,
    }),
  ).rejects.toThrow();
}

/**
 * **A shake is asserted by catching it in flight, and that is the one place
 * this file looks mid-animation on purpose.** The close is only ever checked
 * settled, because it cannot be parked inside; the shake can be *caught*
 * rather than parked, by polling the wrapper's computed transform on every
 * frame from before the press. A nonzero horizontal translation is the shake,
 * and zero is the control back at rest, which is what lets two failures in a
 * row be told apart from one.
 */
export function shakeTranslation(page: Page, moving: boolean) {
  return page.waitForFunction(
    (wantMoving) => {
      const el = document.querySelector('[data-testid="home-goal-shake"]');
      if (!el) return false;
      const t = getComputedStyle(el).transform;
      const x = t === "none" ? 0 : new DOMMatrix(t).m41;
      return wantMoving ? Math.abs(x) > 0.01 : x === 0;
    },
    moving,
    { polling: "raf", timeout: 5_000 },
  );
}

/**
 * Resolves when `count` requests matching `url` have failed from now on.
 *
 * postgrest-js retries a failed GET three times, so a read reports its failure
 * to the screen only on the fourth. Register it before the press that causes
 * the read.
 */
export function failedReads(page: Page, url: RegExp, count: number) {
  let seen = 0;
  return new Promise<void>((resolve) => {
    page.on("requestfailed", (request) => {
      if (url.test(request.url()) && ++seen === count) resolve();
    });
  });
}

/**
 * Makes every GET of `url` answer 500, and resolves nothing: the caller
 * un-routes it.
 *
 * **Refused rather than aborted.** A 500 is an answer, so the read fails at
 * once; an aborted one goes through postgrest's three retries first, and the
 * branch under test is the same either way. Only GETs, so a write still lands.
 */
export async function refuseReads(page: Page, url: string) {
  await page.route(url, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ message: "e2e: this cannot be read" }),
    });
  });
}

/**
 * The app goes away and comes back.
 *
 * `AppState` on the web target is `document.visibilityState` plus the
 * `visibilitychange` event — that is all react-native-web's `AppState` reads —
 * and Playwright cannot truly background a tab, so the property is overridden
 * and the event dispatched by hand. Hidden first and visible after, because
 * the handler acts on the arrival and the departure is what makes it one.
 */
export async function comeBackToTheApp(page: Page) {
  await page.evaluate(() => {
    const show = (state: string) => {
      Object.defineProperty(document, "visibilityState", {
        value: state,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    show("hidden");
    show("visible");
  });
}

/**
 * Whether either overlay was ever mounted over the bar, sampled every frame
 * for as long as the window lasts.
 *
 * **It asserts an existence over a window, which is not an assertion against
 * a clock.** Nothing here reads a duration or a position: the question is
 * only whether a gesture was built at all, and the only way to answer it in
 * the negative is to be watching while the thing that must not animate
 * happens. The same shape as `toneFrames` above, with everything but the
 * mounts taken out.
 */
export function movedAtAll(page: Page, ms: number) {
  return page.evaluate(
    ([sampleMs]) =>
      new Promise<boolean>((resolve) => {
        const began = performance.now();
        let moved = false;
        const step = () => {
          moved ||=
            document.querySelector('[data-testid="home-goal-close"]') !==
              null ||
            document.querySelector('[data-testid="home-goal-travel"]') !== null;
          if (performance.now() - began >= sampleMs) {
            resolve(moved);
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [ms] as const,
  );
}
