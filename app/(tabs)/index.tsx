import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  Cake,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleStop,
  CloudOff,
  type LucideIcon,
  Search,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, View } from "react-native";
import Animated, { FadeOut, useReducedMotion } from "react-native-reanimated";
import {
  Button,
  colors,
  DoseEntry,
  DoseSheet,
  EndingNotice,
  ErrorNote,
  EVENT_ICONS,
  Fab,
  FAB_CLEARANCE,
  GoalBlock,
  Group,
  ILLNESS_ICON,
  LoadingScreen,
  Markdown,
  MarkdownHelp,
  LogSkeleton,
  MealEntry,
  MealSheet,
  MonthCalendar,
  NavRow,
  Screen,
  Sheet,
  Skeleton,
  StoolField,
  StoolMark,
  StoolToggle,
  Text,
  TextField,
  TimePicker,
  TOUCH_TARGET,
  TREATMENT_ICONS,
  useCelebration,
  useToast,
} from "../../components/ui";
import { NOTE_LIMIT } from "../../lib/limit";
import { useDayDoses } from "../../lib/dayDoses";
import { useDayIllnesses } from "../../lib/dayIllnesses";
import { useDayMeals } from "../../lib/dayMeals";
import {
  canEndAt,
  courseDays,
  doseState,
  doseTap,
  endMedicine,
  settleDoses,
  type Dose,
} from "../../lib/doses";
import type { PetIllnessRow } from "../../lib/illnesses";
import { mergeLog, tomaLine, type Toma } from "../../lib/meals";
import {
  birthdayMilestone,
  markCelebrated,
  wasCelebrated,
} from "../../lib/celebrated";
import {
  birthdayOn,
  daysAgo,
  parseISO,
  formatDayDate,
  formatDayHeadline,
} from "../../lib/dates";
import { type Walked, formatDuration, parseDuration } from "../../lib/duration";
import {
  dayKey,
  eventDetail,
  deleteEvent,
  closeSharedWalk,
  closeWalk,
  dayBounds,
  endWithinDay,
  EVENT_KIND_LABELS,
  eventsForDay,
  eventsForMonths,
  formatTimeOfDay,
  logEvent,
  marksForMonths,
  marksWindowRows,
  MAX_WALK_MINUTES,
  minutesBetween,
  parseTimeOfDay,
  replayStop,
  startWalk,
  updateEvent,
  walkCount,
  walkedMinutes,
  walkLengths,
  type EventKind,
  type PetEventRow,
} from "../../lib/events";
import { barProgress, barStateAt } from "../../lib/goalbar";
import { useActivePet } from "../../lib/pet";
import { getMyPet, myPetRole, type PetRow } from "../../lib/pets";
import { useAuth } from "../../lib/auth";
import {
  canCloseWalk,
  sharedWalkMinutes,
  sharedWalkTitle,
} from "../../lib/sharedWalk";
import {
  useWalkAuthorNames,
  walkAuthorNames,
  walkTitle,
} from "../../lib/authors";
import {
  describeTreatment,
  treatmentsFor,
  treatmentsOn,
  vaccineDays,
  type PetTreatmentRow,
  type TreatmentKind,
} from "../../lib/treatments";
import { useSettings, type DurationFormat } from "../../lib/settings";
import {
  enqueueStop,
  flushPending,
  parsePending,
  pendingForDay,
  pendingMinutes,
  pendingWalks,
  serialisePending,
  PENDING_STORAGE_KEY,
  type PendingStop,
} from "../../lib/pending";
import {
  midnightCut,
  NO_RUNNING_WALKS,
  parseRunningWalk,
  walkOutcome,
  walkReminder,
  walkTurn,
  openWalkIn,
  WALK_STORAGE_KEY,
  withoutRunningWalk,
  withRunningWalk,
} from "../../lib/walk";
import {
  describeStools,
  readStools,
  writeStools,
  type Stools,
} from "../../lib/stools";

/**
 * What each kind asks for beyond a time and a note.
 *
 * One sheet serves all four because they are one shape with one variable
 * field: something happened, at a time, and here is the one thing worth
 * saying about it. Four separate forms would be four places for the time
 * field to drift.
 */
const KINDS: Record<
  EventKind,
  {
    label: string;
    action: string;
    editAction: string;
    icon: LucideIcon;
    /**
     * The icon's colour in the log, where the calendar marks that day in the
     * same one. Absent for the two everyday kinds, which stay in the
     * column's own tone — see `Entry`.
     */
    tone?: string;
    /**
     * The one free-text field this kind asks for. The walk has none: it asks
     * for a time range instead, which the sheet renders on its own.
     */
    field?: { label: string; placeholder: string };
    /**
     * The detail line under an entry in the list.
     *
     * Takes the duration format because this is the *reading* side: a walk's
     * length is written the way the tutor asked for in Ajustes. The fields
     * that take a duration are unaffected — `parseDuration` accepts both.
     */
    describe: (event: PetEventRow, format: DurationFormat) => string | null;
  }
> = {
  walk: {
    label: EVENT_KIND_LABELS.walk,
    action: "Añadir paseo",
    editAction: "Editar paseo",
    icon: EVENT_ICONS.walk.icon,
    describe: (event, format) =>
      event.duration_minutes
        ? formatDuration(event.duration_minutes, format)
        : null,
  },
  meal: {
    label: EVENT_KIND_LABELS.meal,
    action: "Añadir comida",
    editAction: "Editar comida",
    icon: EVENT_ICONS.meal.icon,
    field: { label: "Qué ha comido", placeholder: "Pienso" },
    describe: (event) => eventDetail(event, "what"),
  },
  medication: {
    label: EVENT_KIND_LABELS.medication,
    action: "Añadir medicación",
    editAction: "Editar medicación",
    icon: EVENT_ICONS.medication.icon,
    tone: EVENT_ICONS.medication.tone,
    field: { label: "Qué le has dado", placeholder: "Apoquel, media" },
    describe: (event) => eventDetail(event, "what"),
  },
  incident: {
    label: EVENT_KIND_LABELS.incident,
    action: "Añadir incidencia",
    editAction: "Editar incidencia",
    icon: EVENT_ICONS.incident.icon,
    tone: EVENT_ICONS.incident.tone,
    field: { label: "Qué ha pasado", placeholder: "Cojea de la pata derecha" },
    describe: (event) => eventDetail(event, "what"),
  },
};

/**
 * What the floating button offers, in this order.
 *
 * `medication` is left out here and kept in `KINDS`: a dose given is an entry
 * of that kind, marked from its course, and the ones already written are still
 * read, corrected and deleted. Offering it by hand again is adding it here.
 */
const ORDER: EventKind[] = ["walk", "meal", "incident"];

/**
 * How far back the calendar's marks reach, in whole months.
 *
 * One request covers the lot — see `monthsBackBounds`. A year is past any
 * "which day did he have diarrhoea?" anybody asks, and past its edge the
 * marks stop rather than lying, which the calendar says in words.
 */
const MARKED_MONTHS = 12;

/**
 * Takes one pet's walk out of the device's note and leaves the others.
 *
 * **Read, modify, write, because the blob is every pet's.** A bare
 * `removeItem` would clear the walk of a pet nobody was stopping. It throws
 * when storage does, and every caller treats the note as best-effort.
 */
async function clearRunningWalk(petId: string | null): Promise<void> {
  if (!petId) return;
  const raw = await AsyncStorage.getItem(WALK_STORAGE_KEY);
  const next = withoutRunningWalk(raw, petId);
  // **The key goes when its last walk does**, as it did when the note held one:
  // nothing in storage is what a phone that never started a walk looks like.
  if (next === NO_RUNNING_WALKS)
    await AsyncStorage.removeItem(WALK_STORAGE_KEY);
  else await AsyncStorage.setItem(WALK_STORAGE_KEY, next);
}

/** The same clock time, `by` days away. */
function shiftDays(day: Date, by: number): Date {
  const next = new Date(day);
  next.setDate(next.getDate() + by);
  return next;
}

/** The one free-text specific each kind but the walk keeps in `details`. */

/**
 * The rows of a day that has not loaded: one array for every render.
 *
 * A literal `[]` in the render body is a new object each time, and the effects
 * that read `events` would re-run on every render while the day waits.
 */
const NO_EVENTS: PetEventRow[] = [];
/** What the screen says when the account has no pet to show a day of. */
const NO_PET = "Todavía no hay ninguna mascota";
/**
 * The one thing a replay says out loud: the walk a queued stop was for has
 * been deleted from the other phone, so that stop can never be written.
 *
 * **Said because nothing is discarded in silence**, which is the rule the
 * whole queue is built on — and this is the only case where an intent leaves
 * it without reaching the server. A warning rather than an error: nothing
 * went wrong, the record simply moved on without this press.
 */
const WALK_GONE =
  "Un paseo que quedaba por subir ya no existe: se borró desde otro móvil.";

/**
 * Which tier of the goal a day's minutes have reached, on the bar's own
 * scale: 0 below the goal, 1 at it, 2 at double.
 *
 * **Read off `lib/goalbar.ts` rather than compared against a number worked
 * out here.** The bar, the calendar's miniature of it and the celebration all
 * have to agree about where a tier begins, and two surfaces computing that by
 * different arithmetic is exactly the defect this screen used to carry: a
 * `walked >= goal` beside a bar whose own ground came from `barStateAt`. A
 * wrong answer does not throw — it throws confetti at the wrong moment, or
 * withholds it at the right one.
 */
function tierReached(minutes: number, goalMinutes: number | null): 0 | 1 | 2 {
  const progress = barProgress(minutes, goalMinutes);
  return progress === null ? 0 : barStateAt(progress).tier;
}

/**
 * The tier that earns the confetti, and the only one: the top.
 *
 * **Tier 1 lost it on purpose.** The point of the two tiers is that reaching
 * the goal becomes the everyday — most days clear it — and the everyday is
 * not celebrated. Tier 1 keeps the ground turning Aqua, the label under the
 * bar and the calendar's underline; the party is kept for the day that
 * doubles it, which is the one worth marking on the calendar.
 */
const CELEBRATED_TIER = 2;

/**
 * What the top tier's confetti is made of: both tiers' colours.
 *
 * **It was the top tier's violet alone, and that told half the day.** Doubling
 * the goal means having reached it first, and the goal on its own throws no
 * confetti — so a violet-only fall left the Aqua half uncelebrated anywhere.
 */
const CELEBRATION_TONES = [colors.accent, colors.accentFocus] as const;

/** What the sheet is open for: a new entry of a kind, or an existing one. */
type Editing = { kind: EventKind; event: PetEventRow | null };

/**
 * The day view: what happened today, and the fastest way to add to it.
 *
 * This is the screen the product exists for. PRODUCT.md's insight is that
 * logging is **retrospective** — a walk occupies the tutor's hands, so the
 * entry happens after getting home — which shapes the whole screen. The four
 * kinds are one tap from the thumb rather than behind a chooser, the time
 * field opens on the current time so confirming it is the common case, and
 * **every entry is a correction waiting to happen**: tapping a row reopens it.
 *
 * **The goal bar fills in a light neutral, and turns Aqua Glaciar when the
 * goal is met.** Three versions got here. Steel Frost was first, on the
 * reasoning that progress is state rather than an action — but a 4px hairline
 * in a border colour measured 1.64:1 against its own track and did not read as
 * a measure of anything. Then it was Aqua Glaciar filling and Success Green on
 * completion, which read well and put green on eighteen days of a month in the
 * calendar's miniature of it: enough to become the calendar's background
 * colour rather than its exception.
 *
 * So the two states are the same **weight** and differ only in **hue** — Mist
 * Light 11.48:1 and Aqua Glaciar 10.03:1 on the bar's Fjord Slate track — and
 * the hue is the whole message: the measure is neutral while it is being read,
 * and the everyday accent is the conclusion. The scarce accent is not an action
 * on this bar — it is the tier above that conclusion — and the floating action
 * is still the one thing to do on this screen. Success Green keeps the
 * meaning it has everywhere else — a toast, the confetti — which is a **moment
 * that just happened**, never a state sitting on the screen.
 */
/** The local day a `?day=` parameter names, when it names one. */
function dayFromParam(value: string | string[] | undefined): Date | null {
  const parts = typeof value === "string" ? parseISO(value) : null;
  return parts ? new Date(parts.year, parts.month - 1, parts.day) : null;
}

export default function Home() {
  const router = useRouter();
  const toast = useToast();
  const { celebrate } = useCelebration();
  const { settings } = useSettings();
  const { activePetId, loading: activePetLoading } = useActivePet();
  /**
   * The day on screen, and the boundary it cannot pass.
   *
   * **Re-read whenever the app comes back to the foreground**, because it used
   * to be captured once and that is not "wrong until somebody notices" — it is
   * wrong with no way out. `today` caps the forward arrow and the calendar's
   * `maxDate`, so a session opened at 22:00 and reopened at 00:10 called
   * yesterday "Hoy" and could not reach the real day at all without killing
   * the app. The goal confetti would not fire either, on the one walk of the
   * night that earned it.
   *
   * A foreground check rather than a ticking clock: a phone asleep in a pocket
   * does not need a timer, and the moment that matters is the one where
   * somebody picks it up.
   */
  const [today, setToday] = useState(() => new Date());
  /**
   * The day on screen, which another screen may have asked for.
   *
   * **`?day=` exists so another screen can point at a day.** The search finds
   * what happened, and a result that could not lead back to its day would be a
   * date you then have to go and find.
   *
   * **Applied when it changes, not only at mount — measured on the device.**
   * Reading it in the `useState` initialiser looked right and did nothing at
   * all: this screen is a tab, so it is already mounted when another one
   * pushes, the initialiser never runs again, and tapping an entry from
   * December landed on today. This is React's own "adjust state when an input changes" shape —
   * during render, against a remembered value — rather than an effect, which
   * is the derived-state mistake `react-hooks/set-state-in-effect` catches.
   *
   * It sets where to open and then lets go: the arrows and the calendar move
   * from there like any other day, and the parameter is not consulted again
   * until it changes.
   *
   * **Then the parameter is cleared**, in the effect below — a navigation
   * call, which cannot happen during render — with the shape Salud gives
   * `?treatment=`. Left in place, asking for the same day twice would not be
   * a change: open a result from the search, step to another day, search
   * again, open the same day, and the diary would stay where it was. Clearing
   * sets `appliedParam` back to `undefined` here, which moves nothing, so the
   * next `?day=` is a change whatever day it names.
   */
  const { day: askedFor } = useLocalSearchParams<{ day?: string }>();
  const [day, setDay] = useState(() => dayFromParam(askedFor) ?? new Date());
  const [appliedParam, setAppliedParam] = useState(askedFor);

  if (askedFor !== appliedParam) {
    setAppliedParam(askedFor);
    const asked = dayFromParam(askedFor);
    if (asked) setDay(asked);
  }

  useEffect(() => {
    if (askedFor && askedFor === appliedParam) {
      router.setParams({ day: undefined });
    }
  }, [askedFor, appliedParam, router]);
  const [picking, setPicking] = useState(false);
  /**
   * The year of entries the calendar draws its marks from, fetched only once
   * it is opened.
   *
   * **Rows, not a summary** — the summary also folds in the treatments, which
   * arrive on their own schedule. See `marksForMonths`.
   *
   * **Null until the window has answered**, and that is load-bearing rather
   * than tidiness: the treatments are usually already in hand when the
   * calendar opens, and an empty array here would have the grid draw every
   * treatment day as "logged, short of the goal" before it had read a single
   * walk. **A failed read leaves it null too** — see `marksWindowRows`.
   */
  const [markedEvents, setMarkedEvents] = useState<PetEventRow[] | null>(null);
  /**
   * Which pet `markedEvents` and `marksError` were read for.
   *
   * **Without it a reopened calendar draws the other dog's year.** The marks
   * are deliberately kept between openings, so that a reopen shows the grid
   * at once while the new window loads — and with two pets, "the previous
   * rows" can belong to the one the tutor just left. Derived against
   * `petId` where the calendar is drawn, never cleared by an effect.
   *
   * **And this is the first of the two shapes "whose rows are these?" takes
   * in this file, so here is why there are two.** `log.petId` and
   * `treatmentsRead.petId` carry the owner *inside* the state; `marksFor`
   * and `readFor` carry it in a second state *beside* it. The rule is not
   * taste: the owner goes inside when the state is a single object that is
   * written in one go, because then there is exactly one write and the two
   * halves cannot be set apart from each other — the bug that cost three
   * rounds elsewhere in this file was a copy of a fact kept in a ref and
   * updated at some of the writes. It goes beside when the state it
   * describes is not ours to reshape that way: `markedEvents` is a bare
   * `PetEventRow[] | null` the calendar reads, and `runningId` is a bare
   * id, and wrapping either in an object to carry one string would move the
   * unwrapping into every reader. **Both forms are derived at the point of
   * use and neither is ever cleared by an effect** — that part does not
   * vary, and it is what `react-hooks/set-state-in-effect` asks for. Keep a
   * new one in whichever shape its state already has; do not unify them for
   * symmetry.
   */
  const [marksFor, setMarksFor] = useState<string | null>(null);
  /**
   * Every treatment the pet has had, for the day's TRATAMIENTOS section and
   * the calendar.
   *
   * **The whole history, once, not one request per day.** There are a handful
   * a year and `treatmentsFor` is already the request Salud makes; asking for
   * a day at a time would be a round trip on every tap of ‹ for rows that
   * almost never exist. The day's treatments are filtered from it, and so are
   * the calendar's marks and its vaccine watermarks — one read feeding all
   * three, which is also why they cannot disagree.
   *
   * Null until the first answer, and the section stays absent until then:
   * nothing is drawn for a read that has not come back, and the log below
   * does not wait for it. A failed read draws nothing either, and keeps the
   * rows it had for the calendar: see `readTreatments`.
   */
  const [treatmentsRead, setTreatmentsRead] = useState<{
    /** The pet these rows belong to. See `treatments`, which derives from it. */
    petId: string;
    rows: PetTreatmentRow[];
    error: string | null;
  } | null>(null);
  const [marksError, setMarksError] = useState<string | null>(null);
  const [pet, setPet] = useState<PetRow | null>(null);
  /**
   * The log, **and the day it belongs to**.
   *
   * Carrying the key is what lets the screen know its rows are stale without
   * a second flag: `log.day !== dayKey(day)` is derived — and so, since the
   * pet became a second axis, is `log.petId`: see its own docblock below, and
   * `loading` where the two are read together. Derived is what
   * `react-hooks/set-state-in-effect` asks for. Before this the rows simply
   * stayed put while the header changed, so tapping ‹ showed "Ayer" over
   * today's four entries for as long as the network took — a tutor checking
   * "did he walk yesterday?" got a confident yes.
   */
  const [log, setLog] = useState<{
    day: string;
    /**
     * **The pet these rows are, and the second half of the key.** `null` is a
     * read that failed, which is no pet's rows and is said under whichever pet
     * is showing.
     *
     * A day alone cannot tell the log of one dog from another's: switching
     * pets keeps the day on purpose, so the rows of the pet just left carry
     * the right day, the right `attempt` and no error — and are
     * indistinguishable from fresh ones. Measured by reading, not on a
     * device: between `setPet` and the log landing, the new pet's header sat
     * over the old pet's entries, and the staleness rule, finding the new
     * pet's running walk among none of them, cleared it from the device's
     * note. Derived in `loading`, like the day, so there is nothing to keep in
     * step.
     */
    petId: string | null;
    /** The `attempt` this read answered, so a stale log can be told apart. */
    attempt: number;
    events: PetEventRow[];
    /**
     * **A walk still open from before this day began**, read with it and kept
     * apart: not in the day's log, not in its minutes. It is the 23:32 walk
     * that is still out after midnight — see `eventsForDay`.
     */
    carried: PetEventRow[];
    /**
     * Why this day could not be read, or null when it could.
     *
     * **Part of the log, not a second state beside it.** Whether the log holds
     * real rows for a day is one fact made of the day, the rows and this, and
     * three bugs in a row came from keeping a copy of it in a ref that was
     * updated at some of the places the log was written and not at others.
     * With the error inside the object there is one write, and the guard in
     * the pet effect reads the real thing.
     */
    error: string | null;
  } | null>(null);
  /**
   * Fatal: with no pet there is no day to show.
   *
   * **Only while there is nothing on screen.** A failed *action* is not a
   * failed *navigation*: a walk that cannot be saved offline bumps `attempt`,
   * the refetch includes the pet read, and that fails offline too — about
   * seven seconds later, after the pet read's own retries, which used to
   * replace a diary the tutor was looking at with the connection error. The
   * error takes the screen only where there is no pet already showing, so
   * this holds for every present and future caller of the reload and not just
   * the two error branches that exist today.
   */
  const [petError, setPetError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [attempt, setAttempt] = useState(0);
  /**
   * Reads nobody asked for: the one the app does on its way back to the
   * foreground.
   *
   * **A counter of its own rather than a bump of `attempt`, because the day
   * read has to be able to tell the two apart.** A read somebody pressed for
   * owes them an answer, including the bad one; a read that happened because
   * the phone was picked up owes them nothing, and a failure it reports is a
   * day taken away from somebody who did not ask. See the keep in the day
   * effect below, and `keepDiaryOnFailedRead` for the other half of the same
   * rule.
   *
   * **Not `reload` either**, for a second reason: `reload` claims the promise
   * a Reintentar is waiting on, and a re-read nobody pressed must not settle
   * somebody's press.
   */
  const [unasked, setUnasked] = useState(0);
  /**
   * Read the day again, saying nothing about it.
   *
   * **It is the shape the other triggers will reuse.** The queued walk stop
   * needs the same moment — see `docs/plans/2026-10-22-parada-sin-cobertura.md`
   * — so coming back to the app is one named thing to hang it off rather than
   * a counter bumped inside a listener.
   */
  const reread = useCallback(() => setUnasked((n) => n + 1), []);
  /**
   * The walk this device has open for the pet on screen, or null. Read from
   * the device whenever the pet is known or changes, then kept in step by
   * `start`, `stop` and the staleness rule.
   *
   * **Only meaningful while `walkChecked` is true.** It is not cleared when
   * the pet changes, and the read that brings it up to date is asynchronous,
   * so for a moment it holds the previous pet's walk.
   */
  const [runningId, setRunningId] = useState<string | null>(null);
  /**
   * Which pet `runningId` was last read for. See `walkChecked`.
   */
  const [readFor, setReadFor] = useState<string | null>(null);
  /**
   * The stops this device pressed and could not yet tell the server about.
   *
   * **A stop that fails is not a stop that did not happen.** The tutor
   * pressed, the phone recorded the hour, and what is missing is the upload —
   * so the walk is released and the intent waits here and on disk. Read once
   * at mount, by its own effect and apart from the running walk's, and written
   * by the one branch that queues. See `lib/pending.ts` for why `pressedAt` is the datum that
   * justifies the whole arrangement.
   */
  const [pending, setPending] = useState<PendingStop[]>([]);
  /**
   * The same queue, where the replay can reach it.
   *
   * **A ref beside the state, because the replay runs from callbacks that
   * were made before the queue changed.** The replay hangs off a day read,
   * and the day effect may not re-run between a stop being queued and the
   * next read landing; a closure over `pending` would then replay the queue
   * as it was, which is a stop that never goes up. The state is what renders
   * and the ref is what the replay reads, and the two are written together
   * everywhere the queue moves: the mount read, the error branch of `stop`,
   * and the replay itself.
   */
  const pendingRef = useRef<PendingStop[]>([]);
  /**
   * Whether a day read has ended well in this session.
   *
   * **It is half of "there is reason to believe the network is back".** The
   * other half is having a queue to replay, and the two arrive in whichever
   * order the phone decides: on a cold start with a stop waiting on disk, the
   * day read can answer before `AsyncStorage` does, and a replay hung off the
   * read alone would then find an empty queue and do nothing until the next
   * read — which is precisely the "the mark survives several openings of the
   * app" that would reopen the question of a manual retry button. So whoever
   * arrives last fires it.
   */
  const dayRead = useRef(false);
  /**
   * The walk the sheet has written to since it was last fetched, by id.
   *
   * **`stop` reads the fetched row, and the fetched row lags a sheet save.**
   * Between the sheet saving a mid-walk note and the reload landing — well
   * under a second, but not zero — `runningWalk.note` is still empty, so a
   * stop inside the minute would read the walk as untouched and delete a row
   * that already holds something the tutor wrote. Saving the sheet on the
   * running row records its id here, and `stop` treats that as touched
   * alongside the row's own fields. Keyed by id rather than a boolean so a
   * new walk starts clean without anything having to reset it, and it is
   * conservative on purpose: a note written and then erased still closes the
   * walk at a minute instead of deleting it.
   */
  const [writtenToId, setWrittenToId] = useState<string | null>(null);
  /**
   * The walk this device has just closed, and the day and pet it was closed on.
   *
   * **The goal bar's animation, and nothing else.** It is set only where the
   * server has said yes, it carries the minutes the close actually added, and
   * it is read by `GoalBlock` — no other part of the screen consults it, and
   * dropping it would cost the bar its motion and nothing more.
   *
   * **The day travels with it** so that a walk closed just before the arrows
   * are pressed cannot animate the day they land on.
   *
   * **And so does the pet**, for the same reason on the other axis. Choosing
   * another pet keeps the day on purpose, so the day gate below never fires
   * for it, and the goal block unmounts behind the skeleton while the other
   * dog's log loads: it comes back with this close still standing and plays
   * A's ceremony on B's bar, from A's totals to B's measure.
   */
  const [closed, setClosed] = useState<{
    id: string;
    minutes: number;
    /** The day before this walk was counted into it: minutes and walks. */
    before: Walked;
    day: string;
    /** The pet it was closed for, `null` only while none is on screen. */
    pet: string | null;
  } | null>(null);
  // **Dropped the moment the day in view leaves it**, in React's own "adjust
  // state when an input changes" shape — the one `?day=` uses above — rather
  // than in an effect. Reading the stored day at the call site instead would
  // not be enough: the goal block unmounts behind the skeleton while the new
  // day loads, and comes back with no memory of which closes it has already
  // played, so a walk closed minutes ago would animate again on the way back
  // to its own day, and again on every return after that.
  //
  // **The pet is the other half of the gate**, read from `pet` rather than
  // `petId` because that is derived further down and this has to sit here.
  if (
    closed !== null &&
    (closed.day !== dayKey(day) || closed.pet !== (pet?.id ?? null))
  ) {
    setClosed(null);
  }
  /**
   * The day's minutes as this tutor just rewrote them by hand, and the day
   * they were rewritten on.
   *
   * **The same job as `closed` and the same single reader**, for the three
   * ways of changing the minutes that are not a stop: a forgotten walk
   * written in, a duplicate deleted, a duration corrected. The bar is a
   * description and a description follows the data however the data
   * arrived — but only when *this* phone is what moved it. A walk that
   * appears because the other tutor wrote it arrives inside a reload, and a
   * reload is not an action.
   *
   * **Two totals rather than a delta**, because an edit has no minutes of
   * its own: 50 corrected to 35 added nothing and removed nothing that can
   * be named. What the screen is certain of is the day before the press and
   * the day after it, and `editMotion` reads the sign between them.
   *
   * **`overClose` is which close this was recorded over**, and it is the
   * whole of the precedence between the two. An edit may mask a close that
   * is already on screen — the day has moved on since — but a close
   * recorded *after* the edit must not be masked by it, or stopping a walk
   * after correcting one would leave the bar silent. A close newer than the
   * one remembered here drops the edit, in the same "adjust state when an
   * input changes" shape the day gate above uses.
   */
  const [edited, setEdited] = useState<{
    id: string;
    before: Walked;
    after: Walked;
    overClose: string | null;
    day: string;
    /** The pet it was rewritten for. See `closed`. */
    pet: string | null;
  } | null>(null);
  if (
    edited !== null &&
    (edited.day !== dayKey(day) ||
      edited.pet !== (pet?.id ?? null) ||
      (closed?.id ?? null) !== edited.overClose)
  ) {
    setEdited(null);
  }
  const [walkBusy, setWalkBusy] = useState(false);
  /**
   * A tap that arrives while another is still being handled.
   *
   * `walkBusy` is state, so it only closes the door once a render has
   * committed; a train of taps can land before that. A ref flips at once.
   */
  const walkInFlight = useRef(false);
  /**
   * Set by a reload that follows an action which *failed*, and consumed by
   * the pet effect when it runs.
   *
   * **The distinction three rounds kept missing.** The diary is kept when an
   * action failed: a failed *action* must not take it away. It is not kept
   * when the action succeeded and the reload could not confirm it — the write
   * landed, the screen is waiting on a read that will not answer, and the
   * old rows do not show what was written. Silence is the one thing that
   * state must not offer; a walk that cannot be stopped is a wrong duration
   * in the record.
   *
   * **The test is "did the action come back with an error", and the keep
   * path is opt-in from each place that reloads after one.** Two of them
   * today: a start that errored, and a stop that errored and queued itself.
   * Every other reload — a successful start or stop, a saved sheet,
   * Reintentar — leaves the flag alone and shows the error. A third caller
   * is allowed, as long as it is on the error side of that test; the one
   * thing that may never set it is a reload that follows a write the server
   * accepted.
   *
   * **It is no longer the only reason the diary is kept, and the second one
   * deliberately does not come through here.** A read nobody asked for — the
   * one the app does on its way back to the foreground — keeps it too. The
   * test written above cannot answer for that case, because there is no
   * action to have come back with an error: the tutor pressed nothing, they
   * opened their phone. So it is decided in the day effect, from whether
   * anything actually asked for the run, and this flag keeps meaning exactly
   * what it says.
   *
   * **This flag is per-bump and the day effect is what makes it survive one.**
   * It is read and cleared at the top of the run it belongs to; if that run
   * is cancelled before it answers, its terms live on in `unanswered` and the
   * unasked read that replaced it inherits them. A *newer* bump does not
   * inherit anything — it is the current truth, and the one thing that may
   * never keep the diary is a reload following a write the server accepted.
   */
  const keepDiaryOnFailedRead = useRef(false);
  /**
   * What the previous run of the day read was serving, so this one can tell
   * whether a bump caused it or it is the unasked re-read.
   *
   * A ref rather than state: it is bookkeeping, nothing renders from it, and
   * writing it at the top of the effect is what keeps the comparison exactly
   * one run deep.
   *
   * It starts on no day at all, so the first run — the one opening the screen
   * asked for — counts as a bump.
   *
   * **The pet is part of what a run serves.** Choosing another pet moves
   * neither `attempt` nor the day, so without it the switch would read as the
   * unasked re-read — and that one keeps whatever is on screen when its read
   * fails, which here would be the other dog's day.
   */
  const lastRequest = useRef<{
    attempt: number;
    day: string;
    pet: string | null;
  }>({ attempt: 0, day: "", pet: null });
  /**
   * The terms of the read in flight, until a run answers with a log.
   *
   * **A read that is cancelled has not answered, so what was asked of it is
   * still outstanding.** Everything else here is keyed to a run, and a run
   * is exactly the thing a foreground return destroys: it supersedes the
   * read, inherits nothing, and the ask is gone. That is how v0.22.1 came to
   * keep the diary over a walk the server had accepted — the reload that had
   * to confirm it was cancelled one second in, and its replacement counted
   * as "nobody asked". Measured: the control disabled over `En marcha…`, the
   * day saying nothing happened, no message and no Reintentar.
   *
   * So the terms outlive the run and are cleared only when one commits a
   * log. An unasked read inherits them; a bump replaces them.
   */
  const unanswered = useRef<{ asked: boolean; keep: boolean } | null>(null);
  /**
   * How many times a start or a stop has come back with an error. The goal
   * block shakes the control on each bump; a counter because two failures in
   * a row are two shakes.
   */
  const [failed, setFailed] = useState(0);
  /**
   * The press `reload` has not answered yet: one resolver, or nothing.
   *
   * **`Reintentar` runs the button's loading cycle, and the cycle is a
   * promise.** `reload` works by bumping `attempt`, which an effect consumes;
   * the answer therefore has to travel from that effect back to the press,
   * and a ref is the only thing both can reach.
   *
   * **Matched by identity, not by the attempt number.** The obvious key is
   * "the attempt this resolver was created for", and it cannot be written
   * honestly: `setAttempt((n) => n + 1)` is the only bump that is guaranteed
   * to change the value, and it does not report the number it produced.
   * Reading `attempt` from the press's own closure instead would be a copy of
   * state that is correct until a start, a stop or a sheet save bumps it
   * between the last commit and the press — at which point `setAttempt(n + 1)`
   * writes the value that is already there, the effect does not re-run, and
   * the button spins for ever. So the record itself is the key: `reload`
   * stores it and *then* bumps, the effect claims whatever it finds at the
   * top of its run, and only the run that found this very record may answer
   * it. A run already in flight claimed null or an older record and cancels
   * itself the moment `attempt` moves.
   *
   * Three ways it could be left dangling, all closed: a press that supersedes
   * another answers the older one `false` on the spot; a run cancelled by a
   * day change leaves the record in the ref for the run that replaces it; and
   * unmount settles whatever is left — `Button` ignores it, because it checks
   * `alive` before touching state, but a promise nobody can ever settle is
   * not a thing to leave behind.
   */
  const awaitingReload = useRef<{ settle: (loaded: boolean) => void } | null>(
    null,
  );
  /**
   * Hands a waiting press its answer, once, and only from the run that
   * claimed it.
   *
   * `loaded` is what the button shows: the check when the day came back, the
   * alert when it did not.
   */
  const answerReload = useCallback(
    (
      answering: { settle: (loaded: boolean) => void } | null,
      loaded: boolean,
    ) => {
      if (!answering || awaitingReload.current !== answering) return;
      awaitingReload.current = null;
      answering.settle(loaded);
    },
    [],
  );
  useEffect(() => {
    return () => {
      awaitingReload.current?.settle(false);
      awaitingReload.current = null;
    };
  }, []);

  /**
   * Sends the queued stops up, and takes the ones that are settled out.
   *
   * **The three triggers the plan names all arrive here through one of
   * them.** The plan lists coming back to the app, any day read that ends
   * well, and the log's Reintentar; in this screen the first bumps `unasked`
   * and the third bumps `attempt`, and both of those *are* a day read. So the
   * replay hangs off the one moment all three produce — a read that answered
   * — rather than off three call sites that would mostly fire each other.
   * None of them is a connectivity detector: they are moments when there is
   * reason to believe the network is back, which is as much as this app can
   * ever know. The fourth moment, opening the app with a stop already on
   * disk, is `dayRead` above.
   *
   * **Nothing here is said out loud except a rejection.** A replay that fails
   * is not news: the tutor already knows, because the row carries the mark,
   * and a toast on every read that ends well while the signal is still bad
   * would be the app complaining about something it is handling. A rejection
   * is the one case where an intent leaves the queue without being written,
   * so it is the one case that speaks.
   *
   * **What the server accepted is written into the rows in the same commit
   * the queue stops carrying it.** The day's minutes are counted from the
   * rows *plus* the queue, so taking a stop out of the queue and waiting for
   * a re-read to put it in the rows would drop those minutes out of the
   * measure for a round trip — the backwards frame the goal bar spent a
   * version removing. There is nothing optimistic about it: the row is given
   * the length the server has just confirmed, and the next ordinary read
   * agrees.
   */
  const runReplay = useCallback(async () => {
    const queue = pendingRef.current;
    if (queue.length === 0) return;
    const { left, rejected } = await flushPending(queue, replayStop);
    // Nothing settled — the usual answer while the signal is still bad, and
    // the one that must leave every piece of state exactly as it was.
    if (left.length === queue.length) return;

    const settled = new Set(
      queue.filter((stop) => !left.includes(stop)).map((stop) => stop.id),
    );
    const refused = new Set(rejected.map((stop) => stop.id));
    /** The rows the server has just given a length, and the ones it has lost. */
    const uploaded = new Map<string, number>();
    const removed = new Set<string>();
    for (const stop of queue) {
      if (!settled.has(stop.id)) continue;
      // **A rejection takes the row with it**, for consistency rather than
      // for a defect anybody has seen. `gone` means the server has no such
      // row any more, so the queue and the rows should stop carrying it in
      // the same commit, exactly as an upload that worked does.
      //
      // **The window where this shows is very narrow, and that is why no
      // test covers it.** The replay fires from a day read that has just
      // answered, and that read has already refreshed the rows — so a row
      // the server had lost is normally gone from the screen before the
      // replay reports it. The two can only disagree if the other phone
      // deletes the walk in the hundred-odd milliseconds between our read
      // returning and our PATCH landing. Staging that interleaving in
      // Playwright costs far more than the line it would protect.
      if (refused.has(stop.id) || stop.kind === "delete") removed.add(stop.id);
      else uploaded.set(stop.id, stop.minutes);
    }
    // **Filtered from the ref rather than replaced by `left`**, because a
    // stop queued while this replay was in the air is not one of the elements
    // it answered for, and must survive it.
    const next = pendingRef.current.filter((stop) => !settled.has(stop.id));
    pendingRef.current = next;
    setPending(next);
    if (uploaded.size > 0 || removed.size > 0) {
      // **The carried walk too**: a stop queued for a walk that crossed
      // midnight is settled here like any other, or the row would read as
      // open again the moment the queue let go of it.
      const settle = (rows: PetEventRow[]) =>
        rows.flatMap((event) =>
          removed.has(event.id)
            ? []
            : uploaded.has(event.id)
              ? [
                  {
                    ...event,
                    duration_minutes: uploaded.get(event.id) ?? null,
                  },
                ]
              : [event],
        );
      setLog((prev) =>
        prev === null
          ? prev
          : {
              ...prev,
              events: settle(prev.events),
              carried: settle(prev.carried),
            },
      );
    }
    // One per rejection, which the toast queue counts rather than stacks: two
    // walks the other phone deleted is the same sentence twice, said once.
    rejected.forEach(() =>
      toast.show({ variant: "warning", message: WALK_GONE }),
    );
    // Disk below the `set…` calls and after no `await`, for the reason the
    // error branch of `stop` gives: an `await` ends the window React
    // coalesces updates in, and the commit above has to be one render.
    try {
      await AsyncStorage.setItem(PENDING_STORAGE_KEY, serialisePending(next));
    } catch {
      // Best-effort, as everywhere else here. The queue in memory is what
      // this session counts, and what is already up cannot be written twice:
      // a close is conditional on the walk still being open.
    }
  }, [toast]);

  /**
   * One replay at a time, and never a trigger thrown away.
   *
   * **`flushPending` already guarantees one write per element**, so what this
   * guards is the half that lives up here: a second replay of the same queue
   * would wait on the first's writes, read the same rejections out of them
   * and say so a second time — the one thing the replay is allowed to say out
   * loud, said twice for one deleted walk.
   *
   * **A trigger that arrives mid-replay is remembered rather than dropped**,
   * which a bare in-flight flag could not do. A stop queued while a replay is
   * in the air is not one of the elements that replay is answering for, and a
   * flag that simply refused the trigger it came with would leave it sitting
   * there until the next time the tutor opened the app. The loop runs again
   * exactly once per ask, so it ends as soon as the asking does.
   *
   * It is the same shape as `walkInFlight`, for the same reason: state closes
   * the door only once a render has committed, and a ref closes it at once.
   */
  const replaying = useRef(false);
  const replayAsked = useRef(false);
  const replayQueue = useCallback(async () => {
    if (replaying.current) {
      replayAsked.current = true;
      return;
    }
    replaying.current = true;
    try {
      do {
        // Cleared before the run, so an ask that lands during it is kept.
        replayAsked.current = false;
        await runReplay();
      } while (replayAsked.current);
    } finally {
      replaying.current = false;
    }
  }, [runReplay]);

  useEffect(() => {
    let cancelled = false;
    // Best-effort, as `start` and `stop` are: a read that fails is a device
    // with no queue.
    void AsyncStorage.getItem(PENDING_STORAGE_KEY)
      .catch(() => null)
      .then((queue) => {
        if (cancelled) return;
        const stops = parsePending(queue);
        setPending(stops);
        pendingRef.current = stops;
        // **The other order of the same pair.** A day read that already ended
        // well has supplied the reason to believe the network is there, and
        // this is the queue it was missing: see `dayRead`.
        if (stops.length > 0 && dayRead.current) void replayQueue();
      });
    return () => {
      cancelled = true;
    };
  }, [replayQueue]);

  useEffect(() => {
    // **It waits while the stored choice is still being read.** `activePetId`
    // is `null` in two different ways (see `lib/pet.tsx`): while `loading` is
    // up it only means the disk has not answered, and resolving on it would
    // show the oldest pet and swap the diary for the tutor's own a moment
    // later. A non-null id is already a real choice — made this session,
    // before the read landed — and is safe to resolve on, which is why the
    // guard tests both. **It sits above everything else on purpose**: the
    // lines below consume `keepDiaryOnFailedRead` and `awaitingReload`, and a
    // run that goes no further must not have spent them.
    if (activePetLoading && activePetId === null) return;

    let cancelled = false;
    // Taken at the start of the run, so it belongs to this run and to no
    // other: the reload a failed action asked for, and nothing later.
    const afterFailedAction = keepDiaryOnFailedRead.current;
    keepDiaryOnFailedRead.current = false;
    /**
     * Who asked for this read, and on what terms.
     *
     * **What was already loaded is still true**, so a read that fails may be
     * kept quiet — but only when nobody is waiting to be told. v0.15.0 spent
     * four rounds on the version of this that arrives after a failed action;
     * v0.22.0 brought it back by a worse road, where the tutor had pressed
     * nothing at all and coming back to the app with no coverage cost them
     * the day.
     *
     * A press, a navigation, `Reintentar`, the pull gesture and choosing
     * another pet all move `attempt`, the day or the pet. The return to the
     * foreground moves none of them, only
     * `unasked`. So a bump is somebody asking, and a run with no bump behind
     * it is the unasked re-read — **except that it may be standing in for a
     * run it cancelled, and then it is bound by that run's terms.** That is
     * what `unanswered` carries, and it is the whole of the precedence rule:
     *
     * - bump, nothing outstanding → asked, keep only if the action failed;
     * - bump on top of an outstanding read → the newer ask is the truth, and
     *   the outstanding terms are dropped with it (a start that failed and
     *   was pressed again successfully must show that it could not confirm);
     * - no bump, nothing outstanding → the unasked re-read: keep;
     * - no bump, outstanding → inherit, so a return to the foreground cannot
     *   turn an accepted write's reload, a day change or the gesture into a
     *   read nobody asked for;
     * - no bump, outstanding from a failed action → inherit the keep too,
     *   which is the same answer the failed action would have got alone;
     * - two returns in a row → neither bumps and nothing is outstanding:
     *   both unasked, both keep.
     */
    const bumped =
      attempt !== lastRequest.current.attempt ||
      dayKey(day) !== lastRequest.current.day ||
      activePetId !== lastRequest.current.pet;
    lastRequest.current = { attempt, day: dayKey(day), pet: activePetId };
    const terms = bumped
      ? { asked: true, keep: afterFailedAction }
      : (unanswered.current ?? { asked: false, keep: false });
    unanswered.current = terms;
    /** The unasked half of it, which is the only reason the day branch takes. */
    const unaskedRun = !terms.asked;
    // **Claimed here, synchronously, for the same reason.** `reload` stores
    // its resolver and only then bumps `attempt`, so this run — the first one
    // to start after the press — is the one that owes it an answer. See
    // `awaitingReload`.
    const answering = awaitingReload.current;

    // **`getMyPet(activePetId)` and not the list.** The diary draws no
    // switcher, so it has no use for the other sheets; the stored id goes
    // through `pickActivePet` inside, with the same fall back to the oldest,
    // and the failure keeps saying «leer la ficha» — which is the sentence
    // the list read would have changed on this screen.
    //
    // **`cancelled` is what keeps the answers in order.** With `activePetId`
    // in the dependencies a switch fires a second read while the first is in
    // flight, and the slower of the two would otherwise paint the pet the
    // tutor just left over the one they chose. It was already here for the
    // day; the pet is now the second axis that needs it.
    //
    // **The day is not in this effect's gift to reset.** The pet and the day
    // are independent axes: another dog having nothing on the day the tutor
    // was reading is an answer, not an error, and moving them to today
    // because the pet changed would be the app deciding for them.
    getMyPet(activePetId).then(async ({ pet: row, error: failure }) => {
      if (cancelled) return;
      if (failure || !row) {
        const unreadable = failure ?? NO_PET;
        // Answered — whatever the answer is. From here the terms belong to
        // this run and to nothing after it; a read that starts later and
        // nobody asked for is a read nobody asked for.
        unanswered.current = null;
        setPetError(unreadable);
        // **A failed navigation still has to land somewhere visible.** With no
        // pet the error takes the screen. With one already showing it does
        // not — the gate below — so a day that could not be asked for would
        // leave the log on its skeleton with no message and no way back.
        // Hand it to the log, which is the part that could not be loaded.
        // **Unless an action failed and the log holds real rows for this very
        // day:** then this is a failed *action* reloading what is on screen,
        // and the rows are the best answer there is. Both halves matter. The
        // row check is decided from the log itself, inside the updater, so it
        // cannot disagree with what is on screen; the action check is what
        // stops a *successful* write whose reload failed from keeping rows
        // that do not show it — see `keepDiaryOnFailedRead`. **Or nobody
        // asked for this read at all**, which is the same keep for a reason
        // of its own: see `unaskedRun`.
        setLog((prev) =>
          (terms.keep || unaskedRun) &&
          prev &&
          prev.day === dayKey(day) &&
          !prev.error
            ? prev
            : {
                day: dayKey(day),
                petId: null,
                attempt,
                events: [],
                carried: [],
                error: unreadable,
              },
        );
        answerReload(answering, false);
        return;
      }

      setPet(row);
      setPetError(null);
      const {
        events: rows,
        carried,
        error: eventError,
      } = await eventsForDay(row.id, day);
      if (cancelled) return;
      // Answered, as above.
      unanswered.current = null;
      // A failed read of the log does not take the screen down with it: the
      // craft floor's rule is that one component's error must not block the
      // whole interface, and everything above the log comes from the pet.
      //
      // **And a failure nobody asked to hear about does not take the rows
      // either** — the same keep as the branch above, on the other half of
      // the same read: the pet can answer while the day does not.
      //
      // **Only that reason, though.** The failed-action keep has never
      // reached this branch — a failed action whose pet read answers and
      // whose entries do not has always shown the error here — and it does
      // not start now, not even through an inherited `terms.keep`. One
      // behaviour, overlap or no overlap. A read that worked always writes,
      // whoever asked for it.
      setLog((prev) =>
        eventError !== null &&
        unaskedRun &&
        prev &&
        prev.day === dayKey(day) &&
        !prev.error
          ? prev
          : {
              day: dayKey(day),
              petId: row.id,
              attempt,
              events: rows ?? [],
              carried,
              error: eventError,
            },
      );
      // **The day is the pet and its rows**, so a press is answered yes only
      // when both came back. A failed log read is still a failure to the
      // button, because the error it was pressed over is still on screen.
      answerReload(answering, eventError === null);
      // **A read that ended well is the reason to try the queue again**, and
      // it is the moment all three of the plan's triggers reach: a return to
      // the foreground, this screen's Reintentar and the pull gesture each
      // cause exactly this read. A read that failed is not one — there is
      // nothing to believe about the network — so this sits on the far side
      // of the error check and nowhere else. See `replayQueue`.
      if (eventError !== null) return;
      dayRead.current = true;
      void replayQueue();
    });

    return () => {
      cancelled = true;
    };
  }, [
    day,
    attempt,
    unasked,
    answerReload,
    replayQueue,
    activePetId,
    activePetLoading,
  ]);

  /**
   * Lazily, and only while the calendar is open: most visits to the diary
   * never open it.
   *
   * **A window rather than the month on screen**, because the library's
   * header arrows move the month without telling anybody — see
   * `monthsBackBounds`. A year of one dog's entries is one cheap request, and
   * it means paging back says what happened instead of asserting that nothing
   * did.
   *
   * A failed read is kept and said out loud: an empty map and a clean grid are
   * indistinguishable, and a calendar quietly reporting a month of nothing is
   * worse than one admitting it could not look.
   */
  useEffect(() => {
    if (!picking || !pet) return;
    let cancelled = false;
    // The reset lands with the result rather than before the request: a
    // synchronous setState in an effect body is the cascading render
    // `react-hooks/set-state-in-effect` exists to stop.
    eventsForMonths(pet.id, today, MARKED_MONTHS).then((read) => {
      if (cancelled) return;
      // A failed read leaves this null, not an empty list: the grid then
      // marks nothing and says it could not look, instead of drawing every
      // treatment day over a window nobody read. A reopen is untouched — the
      // previous rows stay until this answer replaces them, **when they are
      // this pet's**: another pet's are held by `marksFor` and not drawn.
      setMarkedEvents(marksWindowRows(read));
      setMarksError(read.error);
      setMarksFor(pet.id);
    });
    return () => {
      cancelled = true;
    };
  }, [picking, pet, today, attempt]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      // **Coming back to the app reads the day again, every time.**
      //
      // This used to happen only when the date had turned, because "a
      // `setToday` on every foreground would refetch the day for nothing".
      // That sentence is true of a diary with one reader and false of this
      // one: the ficha is kept by two tutors with a phone each, so the
      // moment this app spends in the background is precisely the moment the
      // other phone may have written the meal. The two of them found it in
      // use, which is how it got measured at all.
      //
      // **A stale diary looks exactly like a current one**: no gap, no mark,
      // nothing to arouse suspicion. That is why this exists and the pull
      // gesture is not enough on its own — nobody pulls down on a day they
      // have no reason to doubt.
      //
      // Silent on purpose: the rows stay up while the read runs (the log's
      // waiting state keys on the day and the pet, not on the attempt), because a
      // skeleton every time the app came forward would be worse than the bug.
      reread();
      const now = new Date();
      // The date turning is a second, rarer thing, and it moves the boundary
      // rather than the data: `today` caps the forward arrow and the
      // calendar.
      if (daysAgo(now, today) === 0) return;
      setToday(now);
      // **The day on screen follows only if it was the old today.** Somebody
      // who left the app reading Tuesday comes back to Tuesday; dragging them
      // to the new day would lose their place to fix a boundary they were not
      // standing on.
      //
      // **Nor while this device has a walk open.** The tutor is holding
      // something half-finished, and moving them off the day it is on loses
      // the row they would tap to stop it.
      if (daysAgo(day, today) === 0 && !runningId) setDay(now);
    });
    return () => sub.remove();
  }, [today, day, runningId, reread]);

  // Hoisted above the early returns, because the birthday effect below is a
  // hook and cannot sit after them. `birthdayOn` takes a null birth date, so
  // this is safe before the pet has loaded.
  const isToday = daysAgo(day, today) === 0;
  const birthdayYears = birthdayOn(day, pet?.birth_date ?? null);
  const petId = pet?.id ?? null;
  /**
   * The plan's meals for the day on screen, and the sheet open on one.
   *
   * Read beside the log and not inside it: they are another table on another
   * schedule, and `lib/dayMeals.ts` owns both the reads and the rule that a
   * pet with no plan costs the diary nothing.
   */
  const {
    tomas,
    expecting: expectingMeals,
    nowMinutes: mealClock,
    reread: rereadMeals,
    rereadMarks,
    tick: tickMeal,
  } = useDayMeals({ petId, day, unasked });
  const {
    all: illnesses,
    onDay: dayIllnesses,
    reread: rereadIllnesses,
  } = useDayIllnesses({ petId, day, unasked });
  /** The courses' doses for the day, and the sheet open on one. */
  const {
    doses,
    expecting: expectingDoses,
    nowMinutes: doseClock,
    reread: rereadCourses,
    rereadDoses,
    give: giveDose,
    medicines,
  } = useDayDoses({ petId, day, unasked });
  const [doseOpen, setDoseOpen] = useState<Dose | null>(null);
  const [mealOpen, setMealOpen] = useState<Toma | null>(null);
  /**
   * The role on the pet, asked when a given dose is opened: ending its course
   * is a tutor's. As in Salud, only a role known to be refused hides it.
   */
  const [roleRead, setRoleRead] = useState<{
    petId: string;
    role: string | null;
  } | null>(null);
  const openedDose = editing?.event?.medicine_id != null;
  useEffect(() => {
    if (!openedDose || !petId) return;
    let cancelled = false;
    void myPetRole(petId).then(({ role }) => {
      if (!cancelled) setRoleRead({ petId, role });
    });
    return () => {
      cancelled = true;
    };
  }, [openedDose, petId]);
  /**
   * **Whether `runningId` has been read for the pet on screen.** Derived, not
   * an effect keeping one state in step with another: the read below records
   * which pet it answered for, and this compares.
   *
   * It exists for two defects, and both are the same gap. React commits the
   * first render with a pet before any effect runs, so that frame has
   * `runningId === null` *always* — and a start offered there opens a second
   * walk over a first the device has not been asked about, whose id the write
   * then overwrites. And when the pet changes, `runningId` still holds the
   * previous pet's walk until the read lands: the staleness rule, running with
   * pet A's id over pet B's rows, would find A's walk missing, call it stale
   * and clear B's note. So the block is withheld (`busy`) and the staleness
   * rule does not run until this is true.
   */
  const walkChecked = readFor === petId;
  /**
   * The treatments of the pet on screen, or nothing yet.
   *
   * **Derived from `petId` rather than cleared when it changes.** The rows in
   * state belong to whichever pet was read last, and for the length of one
   * request after a switch that is the other one: the day's TRATAMIENTOS
   * section and the calendar's vaccine watermarks would show a dose the dog
   * on screen never had.
   */
  const treatments =
    treatmentsRead && treatmentsRead.petId === petId ? treatmentsRead : null;
  /** The calendar's window, on the same terms: this pet's or none. */
  const marked = marksFor === petId ? markedEvents : null;
  const marksFailure = marksFor === petId ? marksError : null;

  // **The running walk is read once the pet is known, and again whenever the
  // pet is another.** The device's note holds every pet's walk, so there is
  // nothing to read until there is a pet to ask about — which is why this is
  // not part of the queue's mount read, which sits higher up.
  useEffect(() => {
    if (!petId) return;
    let cancelled = false;
    // **Per key, so one unreadable value does not take the other with it.** A
    // read that fails is a device with no note, which is what a phone that
    // has never started a walk looks like: the block offers Empezar. The same
    // best-effort bargain `start` and `stop` already make.
    const read = (key: string) => AsyncStorage.getItem(key).catch(() => null);
    void Promise.all([read(WALK_STORAGE_KEY), read(PENDING_STORAGE_KEY)]).then(
      ([walk, queue]) => {
        if (cancelled) return;
        const running = parseRunningWalk(walk, petId);
        // **A walk the queue already holds is not running.** The release
        // writes the queue and only then clears the note, so a process killed
        // between the two comes back with both on disk — and a walk counted
        // live *and* as pending is counted twice, on the one screen whose
        // whole job is a single total. The queue is the later fact, so it
        // wins.
        //
        // **The queue is asked here, from disk, and not taken from state.**
        // This read used to share a `Promise.all` with the queue's own, so the
        // two arrived together and the question could not be asked before the
        // answer. Now they are two effects, and whichever lands first must
        // not decide: this one reads the queue itself, so it never waits for
        // the other, and it also checks `pendingRef` — which is what a queue
        // built since mount (a stop released this session, then the pet
        // changing) looks like before the disk has caught up. A walk in
        // either one is not running.
        //
        // **Do not replace either half with the `pending` state, and do not
        // drop either.** Nothing tests this — it lives in the screen — so this
        // comment is the whole net. With only the state, a read that lands
        // before the queue's effect sees an empty queue and counts a queued
        // walk as running *and* as pending: the double count above, silently.
        // With only the disk, a stop queued in this session and not yet
        // written reads as running. Remove either and nothing fails.
        const queued = [...parsePending(queue), ...pendingRef.current];
        setRunningId(
          running !== null && queued.some((stop) => stop.id === running)
            ? null
            : running,
        );
        // **Together with `runningId`, in the same batch**, so no render sees
        // one without the other.
        setReadFor(petId);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [petId]);

  /**
   * **Memoizados porque el calendario no sobrevive a un manejador nuevo.**
   * `MonthCalendar` construye su `onChange` sobre éste, y la librería tira el
   * mes que muestra cuando ese manejador cambia de identidad — ver su
   * docblock. Una flecha en línea aquí devolvía la rejilla al mes de hoy cada
   * vez que el día se renderizaba, que es cada vez que una lectura aterriza.
   */
  const pickDay = useCallback((picked: Date) => {
    setDay(picked);
    setPicking(false);
  }, []);
  const goToToday = useCallback(() => {
    setDay(today);
    setPicking(false);
  }, [today]);

  /**
   * The treatments, read again every time the diary comes back into focus.
   *
   * **On focus rather than once, because they are written two tabs away.** The
   * diary is a tab, so it is already mounted when somebody records a
   * treatment in Salud, and a read at mount would keep showing the dose as it
   * was — which is the exact defect this feature exists to remove: correct
   * the Milbemax in Salud and the diary would still say the old thing. Salud
   * reads on its own mount for the same reason it never needed this.
   *
   * The result is set from the promise, never in the effect body, so none of
   * this is the cascading render `react-hooks/set-state-in-effect` reports.
   * A failed read draws no section and says nothing about it: the section is
   * absent, not an error line, and the reasons are written where it is drawn.
   * The rows it had stay, because the calendar still marks from them.
   */
  const readTreatments = useCallback(
    async (isCancelled: () => boolean) => {
      if (!petId) return;
      const { treatments: rows, error } = await treatmentsFor(petId);
      if (isCancelled()) return;
      setTreatmentsRead((held) => ({
        petId,
        // A read that failed keeps the rows it had rather than blanking the
        // calendar: a stale mark beats a grid that claims nothing was given.
        // The day's section does not draw while `error` is set.
        //
        // **Only this pet's, though.** Held rows of the pet just left are not
        // a stale mark, they are another dog's vaccines.
        rows: error && held?.petId === petId ? held.rows : rows,
        error,
      }));
    },
    [petId],
  );
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void readTreatments(() => cancelled);
      return () => {
        cancelled = true;
      };
    }, [readTreatments]),
  );

  /**
   * **And coming back to the app re-reads them too.**
   *
   * The effect above hangs off `useFocusEffect`, which answers to navigation
   * between tabs and not to the app's own lifecycle: putting the app in the
   * background does not blur a screen, so coming back from it never touched
   * the treatments. v0.22.0 fixed exactly this for the day's entries and left
   * the treatments behind — the same defect, for another kind of row. A tutor
   * who writes down a vaccine on their phone stays invisible on the other one
   * until somebody changes tab, presses Reintentar or pulls down.
   *
   * **It keys on `unasked` because that is what coming back means here.**
   * `reread` is called from the `AppState` handler and from nowhere else, so
   * the counter moves when, and only when, the app comes to the front. That
   * is cheaper and far less invasive than moving the handler down the file to
   * reach `readTreatments`, and a ref is not an option: writing one in render
   * is what `react-hooks/refs` reports.
   *
   * `unasked === 0` is the mount, which the effect above has already covered.
   *
   * **The zero-delay timeout is not decoration.** `readTreatments` sets state
   * before its first await, and a synchronous `setState` in an effect body is
   * the cascading render `react-hooks/set-state-in-effect` exists to stop —
   * measured here: without it, lint refuses the file. This is the shape the
   * `now` refresh above already uses for the same reason, followed rather
   * than invented a second time. The alternative was moving the `AppState`
   * handler below `readTreatments` so the call sits in an event handler,
   * where state is ordinary; it drags the three hoisted lines above it along
   * and turns a three-line change into a ninety-line move through the one
   * file in this project that has twice rewritten a real walk.
   *
   * Safe by something `readTreatments` already guarantees and this does not
   * re-implement: **a failed read keeps the rows it had**. So a read nobody
   * asked for cannot take the treatments off a screen that was showing them,
   * which is the rule three versions were spent on for the day's entries.
   */
  useEffect(() => {
    if (unasked === 0) return;
    let cancelled = false;
    const soon = setTimeout(() => void readTreatments(() => cancelled), 0);
    return () => {
      cancelled = true;
      clearTimeout(soon);
    };
  }, [unasked, readTreatments]);

  /**
   * Everything the screen reads, read again.
   *
   * **The treatments come back with the rest of it.** `attempt` drives the
   * pet, the log and the calendar's window, while the treatments hang off
   * focus and the pet's id. A failed treatments read draws nothing, so the
   * screen's Reintentar is the one button that can bring them back without
   * leaving the tab, and it has to re-read them too. Otherwise a tutor whose
   * connection came back would see the log recover and the day's treatments
   * stay missing.
   *
   * It is defined here rather than above because it calls `readTreatments`,
   * which needs the pet's id; nothing between the two uses it.
   *
   * **It resolves when the day has answered**, true when it loaded and false
   * when it did not, because that is what makes `Button` run its loading
   * cycle: the cycle is engaged by a promise and nothing else. Returning
   * `void` is what left both Reintentar mute — offline, seven seconds of a
   * press with nothing to show for it (PRODUCT.md, 2026-10-21). The treatments
   * ride along and are deliberately not part of the answer: a failed
   * treatments read draws nothing at all, so it is not a failure the button
   * can honestly report.
   *
   * **The message is not cleared on the way in.** It used to be, and on the
   * screen-wide error that swapped the whole screen for the full-screen
   * spinner the instant the button was pressed — the button was gone before
   * it could say it was working, and the sentence saying what had happened
   * went with it. The pet read clears it on success and writes it again on
   * failure, which is the only place that knows.
   */
  const reload = useCallback(() => {
    void readTreatments(() => false);
    // The meals ride along like the treatments, and like them are not part
    // of the answer: a failed read of theirs draws nothing.
    rereadMeals();
    rereadCourses();
    rereadIllnesses();
    // The resolver goes in **before** the bump: the effect run that the bump
    // causes claims it on the way past. See `awaitingReload`.
    const superseded = awaitingReload.current;
    const settled = new Promise<boolean>((resolve) => {
      awaitingReload.current = { settle: resolve };
    });
    // A press this one has taken the read away from: nothing will answer it
    // now, and a promise that never settles is a button that spins for ever.
    superseded?.settle(false);
    setAttempt((n) => n + 1);
    return settled;
  }, [readTreatments, rereadMeals, rereadCourses, rereadIllnesses]);

  /**
   * Pulling the diary down reads it again, and says so while it does.
   *
   * **Agency, not correction.** The re-read on return is for the days when
   * nothing makes anybody suspect the day is behind; this is for the moment
   * it already does — the other tutor says "ya lo he apuntado" and the day
   * can be asked again without changing day or killing the app.
   *
   * It is `reload`, the same thing Reintentar does: everything the screen
   * reads, read again, treatments included. A gesture the tutor made is
   * allowed to settle a Reintentar they also pressed — it answers the same
   * question — which is why this one may call `reload` where the silent
   * re-read may not.
   *
   * **The indicator stays up until the day has answered**, because that is
   * what the gesture promised. `reload` resolves false on a failure, and the
   * failure is already said where it happened: the log's own error region
   * and its Reintentar. Nothing here repeats it.
   */
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(() => {
    setRefreshing(true);
    void reload().finally(() => setRefreshing(false));
  }, [reload]);

  /**
   * **The birthday gets the confetti, once a year, on the day itself.**
   *
   * The same rule the goal's confetti follows: it fires on a threshold being
   * crossed, and a year is a threshold. Navigating back to a past birthday is
   * bookkeeping and gets nothing, which is why this asks for `isToday`; and
   * the year it has already fired for is remembered on the device, so opening
   * the app twice on the same birthday is not two parties.
   *
   * Year 0 is the day the animal was born, which the header names but does
   * not celebrate — there is no year to have crossed yet.
   */
  useEffect(() => {
    if (!petId || !isToday || birthdayYears === null || birthdayYears < 1) {
      return;
    }
    const milestone = birthdayMilestone(petId, day.getFullYear());
    let cancelled = false;
    wasCelebrated(milestone).then((already) => {
      if (cancelled || already) return;
      void markCelebrated(milestone);
      celebrate();
    });
    return () => {
      cancelled = true;
    };
  }, [petId, isToday, birthdayYears, day, celebrate]);

  // Hoisted for the same reason: the walk's hooks below read them, and a hook
  // cannot sit after the early returns. Every one is safe before the pet loads.
  const loading =
    log === null ||
    log.day !== dayKey(day) ||
    (log.petId !== null && log.petId !== petId);
  const events = loading ? NO_EVENTS : log.events;
  const carried = loading ? NO_EVENTS : log.carried;
  // Who walked him, by first name: read once per ficha and again only when
  // an author nobody has asked about appears. Keyed by the pet the rows
  // belong to, not the one being loaded, so the two never disagree.
  // See `lib/authors.ts`.
  const walkers = useWalkAuthorNames(loading ? null : log.petId, events);
  /** Not fatal: the header, the goal and the actions all still work. */
  const logError = loading ? null : log.error;
  /**
   * What Salud recorded on this day, which the diary only reads.
   *
   * **`administered_on` is a date, so these have no hour and go after the
   * timed entries.** Inventing a time for them would put the pill at a moment
   * nobody wrote down, and sorting them among the walks would claim an order
   * that was never known.
   */
  const dayTreatments = treatments ? treatmentsOn(treatments.rows, day) : [];
  /**
   * The queued stops the day in view has to account for — matched against
   * its rows, because the queue carries no day of its own and a walk the
   * other tutor has already closed must not be counted twice.
   *
   * **The matching is in `lib/pending.ts` and unit-tested**, for the reason
   * the whole of that module is: a wrong answer does not throw, it counts
   * the dog's minutes twice.
   */
  const pendingHere = pendingForDay(pending, events);
  /**
   * The same stops, addressed by the row they belong to, so a row can say it
   * is not uploaded yet and say how long it was.
   *
   * **Built from `pendingHere` and from nothing else**, which is the whole
   * point of it being here rather than in `Entry`. A pending row has no
   * length on the server — the close never landed — so the minutes it shows
   * can only come from the queue, and the total under it is summed from this
   * very list. A row that read the raw queue instead would keep showing its
   * own number for a walk the other tutor had already closed, while the
   * measure counted the server's: the one disagreement this screen must not
   * be able to have.
   */
  const pendingById = new Map(pendingHere.map((stop) => [stop.id, stop]));
  /**
   * The day's minutes, **the stops still waiting to be uploaded included**.
   *
   * This is the optimistic update, and it is not decoration. A stop that
   * fails releases the walk, so the live minutes the bar was drawing stop
   * being drawn; if the pending ones did not take that place at the same
   * instant the bar would step backwards on the press — the frame v0.15.0
   * was spent removing. They are added here, where the day is counted once,
   * so that every reader of the total has them: the measure, the bar, the
   * close's `recordedBefore` and the celebration's threshold. A second place
   * that added them would be a second place that could disagree.
   */
  const walked = walkedMinutes(events) + pendingMinutes(pendingHere);
  /**
   * The same rows, counted: how many walks those minutes came in.
   *
   * Read here beside the total and never apart from it — the measure states
   * both in one sentence, and a count from a different read of the day is a
   * number the bar underneath would not add up to. **Including the pending
   * walks for that very reason**: minutes the sentence counts in a walk it
   * does not is a sentence that does not add up.
   */
  const walks = walkCount(events) + pendingWalks(pendingHere);
  /**
   * The same rows again, one length each: what the bar cuts the day into.
   *
   * **The third reading of one day, and it travels beside the other two
   * rather than replacing them.** `walked` and `walks` are the measure's
   * sentence and nothing about them changes here; this is the list behind it,
   * and `walkLengths` is pinned against both in Jest so the three cannot drift
   * into saying different things about the same rows.
   *
   * **The queued stops go in by id, not on the end.** A total may add them
   * last and be right; a list may not — a walk closed on a phone with no
   * signal happened at the hour its row says, between two others, and the
   * cuts are read against the day in order.
   */
  const walkMinutes = walkLengths(
    events,
    new Map(
      pendingHere.flatMap((stop) =>
        stop.kind === "close" ? [[stop.id, stop.minutes] as const] : [],
      ),
    ),
  );
  /**
   * The day's minutes **as the goal block is allowed to state them**, which is
   * null when nobody knows.
   *
   * **A failed read is written into the log as no rows plus an error, and no
   * rows is not zero minutes.** The log's own region has checked `error`
   * before `events.length === 0` since the day it learned to; the measure
   * above it was handed `walked` and counted the same empty array as a fact.
   * It then said "0 min paseados" — in larger type and higher on the
   * screen than the sentence that rule was written for, and on a close whose
   * reload failed it said it directly above a bar painted past the goal.
   * PRODUCT.md: an empty state may never stand in for a failed read, because
   * zero minutes is a claim about the dog's day and an unread log is a claim
   * about the network. **Nothing downstream of rows that could not be read
   * may assert a number.**
   *
   * **Rows that did arrive outrank the error**, which is the failed-action
   * keep: an action that failed over a diary already on screen leaves real
   * rows and a message, and those rows are still the day's minutes.
   *
   * Only the block's own measure takes this. `walked` stays a number
   * everywhere it is arithmetic rather than a statement — the close's
   * `recordedBefore`, the celebration's threshold — and both of those need a
   * running row to reach them, which a day with no rows has not got.
   */
  const measured: Walked | null =
    logError !== null && events.length === 0
      ? null
      : { minutes: walked, walks };
  const goal = pet?.exercise_goal_minutes ?? null;
  /**
   * Whether the day has already had the one celebration it gets.
   *
   * It is the **top** tier, not the goal the tutor typed: see
   * `CELEBRATED_TIER`. Both gates below read it, so a second walk on a day
   * that already doubled stays quiet.
   */
  const celebrated = tierReached(walked, goal) === CELEBRATED_TIER;
  /**
   * Whether the rows on screen answer the *current* request.
   *
   * **A day that matches is not enough.** Starting a walk sets `runningId` and
   * asks for a reload, and until that reload lands the rows are the ones read
   * before the walk existed — the new row is, rightly, not among them. Judging
   * the flag against those rows would call it stale and drop it, a second
   * after the tutor pressed start.
   */
  const fresh = !loading && log.attempt === attempt;

  /**
   * The walk that is running, read from the day's rows rather than from this
   * device.
   *
   * **Which phone pressed start is not part of the question.** It used to be:
   * the row was found by the id this device had stored, so a walk the other
   * tutor opened was invisible here. Measured on 16-12-2026 — the partner took
   * Loki out at 10:02 from their phone, and this screen showed the row in the
   * day's log while the headline said «Loki aún no ha salido» and the control
   * offered to start one. Pressing it would have opened a second walk, and
   * closing both would have counted the minutes twice against the goal. The
   * row has been a shared fact since `startWalk` wrote it; only the reading
   * was private.
   *
   * **Derived, never a second piece of state.** An effect keeping one state in
   * step with another is the defect `react-hooks/set-state-in-effect` exists
   * to report, and the walk's start is already in the row.
   *
   * **A row with a length is not running**, whatever any flag says: the tutor
   * can open the live row and write one in the sheet, which closes the walk
   * without going through the control. `openWalkIn` asks `walkOutcome` the
   * same question the effect below asks, so neither can drift from the other.
   */
  //
  // **Ni solo hoy, ni solo las filas del día.** Las dos cosas se suponían y
  // las dos fallaron el 18-12-2026: Loki salió a las 23:32 y, pasada la
  // medianoche, hoy no tenía su fila y el viernes ya no era hoy, así que el
  // paseo no estaba en curso en ninguna parte —«aún no ha salido», un botón
  // de empezar otro, y la fila del viernes abriéndose con su salida en HASTA—.
  // Ahora hoy mira también el paseo que sigue abierto desde antes de su
  // medianoche (`carried`), y el día en que empezó lo sigue viendo en curso.
  // Otros días no pueden tener uno: `openWalkIn` deja fuera cualquier fila
  // abierta de hace más de `MAX_WALK_MINUTES`.
  const runningWalk = openWalkIn(
    // **Un paseo cuyo parar está en cola no está en curso**, aunque la fila
    // del servidor siga abierta: el parar no ha llegado todavía. La app ya
    // tenía esta regla —el efecto de montaje la escribe para el id del
    // dispositivo, y por la misma razón, que es no contar un paseo vivo *y*
    // pendiente a la vez en la pantalla cuyo trabajo entero es un único
    // total. Leer el servidor en vez del dispositivo no la deroga: la hereda.
    [...carried, ...events].filter(
      (event) => !pending.some((stop) => stop.id === event.id),
    ),
    new Date(),
  );
  const walkingSince = runningWalk ? new Date(runningWalk.occurred_at) : null;
  /**
   * **What today's bar counts of a walk that began yesterday: from midnight.**
   * The stop saves the walk cut there (`midnightCut`), so the live segment
   * draws the share that will land on this day and not the minutes that
   * belong to the one before.
   */
  const liveSince =
    walkingSince && isToday
      ? new Date(
          Math.max(
            walkingSince.getTime(),
            new Date(dayBounds(day).from).getTime(),
          ),
        )
      : walkingSince;

  // Three ways a flag stops meaning anything, and all three drop it without
  // writing: the row is gone — deleted on the other phone — or it has been
  // closed by hand, or the walk has been open past the column's ceiling, which
  // is the forgotten stop. Only once the day's rows have actually loaded for
  // this request, or every reload would clear it on the way past, and only on
  // the day the walk belongs to, or paging back a week would clear a walk that
  // is running fine.
  useEffect(() => {
    if (!walkChecked || !runningId || !petId) return;
    if (!fresh || logError || !isToday) return;
    const row = [...carried, ...events].find((event) => event.id === runningId);
    const stale =
      !row ||
      row.duration_minutes !== null ||
      walkOutcome(new Date(row.occurred_at), new Date()).action === "abandon";
    if (!stale) return;
    // **The flag drops whether or not the write does.** Hanging the state
    // change off a resolved `removeItem` meant a rejection left `runningId`
    // standing — and nothing re-runs this effect, because its deps do not
    // change — so the block went on offering a stop for a walk that is gone,
    // on a day the screen will not leave, since the `AppState` pin keys on
    // `runningId`. The write is best-effort, as in `start` and `stop`.
    clearRunningWalk(petId)
      .catch(() => {
        // The row is the fact; the device's note is only a note.
      })
      .finally(() => setRunningId(null));
  }, [
    walkChecked,
    runningId,
    petId,
    events,
    carried,
    fresh,
    logError,
    isToday,
  ]);

  const petName = pet?.name ?? null;
  /**
   * Opens a walk now. The press handling — the in-flight guard, the busy
   * state — belongs to the two callers, `start` and `closeAndBegin`, so that
   * the shared-walk dialog can close the other walk and open this one inside
   * a single busy span.
   */
  const begin = useCallback(async () => {
    if (!petId) return;
    // The write comes first and the state follows it. A block that says "De
    // paseo" over a walk the server never accepted is worse than a tap that
    // visibly did nothing.
    const { id, error } = await startWalk(petId);
    if (error || !id) {
      toast.show({
        variant: "error",
        message: error ?? "No se ha podido empezar el paseo",
      });
      // **And the day is reloaded on the way out.** `withTimeout` abandons
      // the request after twelve seconds; the insert may well have
      // committed on the other side of it. The tutor reads the error and
      // presses start again, and now there are two open walks — the first
      // one invisible until something else happens to trigger a read. It is
      // visible and deletable the moment the log says it exists.
      keepDiaryOnFailedRead.current = true;
      setAttempt((n) => n + 1);
      setFailed((n) => n + 1);
      return;
    }
    // **The device's note is best-effort; the row is the fact.** A storage
    // failure here must not escape, or the row exists and the flag does not
    // and the block offers Empezar over a live walk. The walk runs for this
    // session either way.
    try {
      await AsyncStorage.setItem(
        WALK_STORAGE_KEY,
        withRunningWalk(
          await AsyncStorage.getItem(WALK_STORAGE_KEY),
          petId,
          id,
        ),
      );
    } catch {
      // Not worth interrupting a walk for.
    }
    setRunningId(id);
    setAttempt((n) => n + 1);
    // **Only here, on a walk that starts now.** One typed in afterwards is
    // already over, and a reminder to take the bags would be a joke at the
    // tutor's expense. Which sentence it is turns with the half day: see
    // `walkTurn`.
    if (petName) {
      toast.show({
        variant: "info",
        message: walkReminder(petName, walkTurn(new Date())),
      });
    }
  }, [petId, petName, toast]);

  const { session } = useAuth();
  const me = session?.user.id ?? null;
  /**
   * The walk the server says is open when this screen offered «Empezar», and
   * whether this account may close it. Null while there is no dialog.
   */
  const [shared, setShared] = useState<{
    walk: PetEventRow;
    canClose: boolean;
    /** False when `pet_role` did not answer and `canClose` is a guess. */
    roleKnown: boolean;
    /** The walker's first name, read with the dialog rather than after it. */
    name: string | null;
    /**
     * What «Parar» goes on to do: `begin` from «Empezar» on a stale
     * screen, `stop` from «Terminar paseo» on somebody else's walk.
     */
    then: "begin" | "stop";
  } | null>(null);

  /**
   * Raises the dialog over `open`: whose walk, whether this account may close
   * it, and the walker's name.
   *
   * Ours needs no question; anybody else's asks `pet_role`. A role that did
   * not arrive offers the close, and `closeSharedWalk` is then what says
   * whether it was allowed.
   *
   * **The name is asked for here, beside the role**, and not left to the
   * diary's own reader: that one knows only the walks already on screen, so
   * the dialog opened as «Loki ya está de paseo» and became «Ane está
   * paseando a Loki» two round trips later — after a screen reader had
   * announced the first one.
   */
  const ask = useCallback(
    async (open: PetEventRow, then: "begin" | "stop") => {
      if (!petId) return;
      const mine = me !== null && open.created_by === me;
      let canClose = mine;
      let roleKnown = true;
      let name: string | null = null;
      if (!mine) {
        const [{ role, error: unread }, { names }] = await Promise.all([
          myPetRole(petId),
          walkAuthorNames(petId),
        ]);
        roleKnown = unread === null;
        canClose = !roleKnown || canCloseWalk(role, open.created_by, me);
        name = open.created_by ? (names[open.created_by] ?? null) : null;
      }
      setShared({ walk: open, canClose, roleKnown, name, then });
    },
    [petId, me],
  );

  /**
   * «Empezar paseo», asked of the server rather than of the screen.
   *
   * **The screen can be ten minutes old.** The diary re-reads on focus, on
   * return and on pull, not while a phone lies open on the table, so the
   * other tutor's walk may be open on the server and nowhere here. Starting
   * blind opened a second walk and counted the minutes twice. So the day is
   * read again first, and an open walk raises the shared-walk dialog
   * (`docs/specs/2026-12-21-paseo-compartido-design.md`) instead.
   *
   * **A walk whose stop is in this phone's queue is not open**, though its
   * row still is: that is the case that took `0014` down, and the same rule
   * `runningWalk` keeps. `pendingRef`, because this callback may be older
   * than the last stop.
   *
   * **A read that fails starts as before**, and offline that start fails with
   * the sentence it always had: the dialog is a courtesy over a fresh read,
   * never a gate in front of the primary action.
   */
  const start = useCallback(async () => {
    if (!petId || walkInFlight.current) return;
    walkInFlight.current = true;
    setWalkBusy(true);
    try {
      const now = new Date();
      const {
        events: rows,
        carried: before,
        error,
      } = await eventsForDay(petId, now, now, { retry: false });
      // `carried` too: a walk still open from before midnight is as open as
      // one from this morning, and `runningWalk` already counts it.
      const open = error
        ? null
        : openWalkIn(
            [...before, ...rows].filter(
              (row) => !pendingRef.current.some((stop) => stop.id === row.id),
            ),
            now,
          );
      if (!open) {
        await begin();
        return;
      }
      await ask(open, "begin");
      // The read behind the dialog goes on screen too, so «Que siga» lands on
      // a diary that shows the walk, its stop control and its walker's name.
      keepDiaryOnFailedRead.current = true;
      setAttempt((n) => n + 1);
    } finally {
      // **Last, so no committed render shows Empezar enabled over a walk that
      // is already written.** Busy clears in the same batch that sets
      // `runningId`, which is what `onStart` is withheld on.
      walkInFlight.current = false;
      setWalkBusy(false);
    }
  }, [petId, ask, begin]);

  /**
   * «Parar y salir»: the open walk closed whole, then ours opened.
   *
   * Three answers, and only one of them starts a walk:
   * - **done** — closed by us, or already closed or deleted by the other
   *   phone. What was asked for is true, so there is no error to show, and
   *   ours starts.
   * - **refused** — the access changed since the dialog asked. Said, and
   *   nothing starts.
   * - **failed** — no connection, most likely. The close is queued like any
   *   stop, with the hour pressed, and ours is **not** attempted: it needs
   *   the server, and half a «Sí» must not look like a whole one.
   */
  const closeAndBegin = useCallback(async () => {
    const asked = shared;
    setShared(null);
    if (!asked || walkInFlight.current) return;
    const { walk } = asked;
    walkInFlight.current = true;
    setWalkBusy(true);
    try {
      const pressedAt = new Date();
      const minutes = sharedWalkMinutes(new Date(walk.occurred_at), pressedAt);
      const { outcome, error } = await closeSharedWalk(walk.id, minutes);
      if (outcome === "done") {
        await begin();
        return;
      }
      keepDiaryOnFailedRead.current = true;
      setAttempt((n) => n + 1);
      setFailed((n) => n + 1);
      // **Queued only when the role said the close is ours to make.** A
      // queued close is replayed by `replayStop`, which cannot tell a close
      // RLS ignored from one that landed: a sitter's would leave the queue as
      // done, the walk would stay open, and the toast would have promised it.
      if (outcome === "refused" || !asked.roleKnown) {
        toast.show({ variant: "error", message: error ?? "" });
        return;
      }
      const queued = enqueueStop(pendingRef.current, {
        kind: "close",
        id: walk.id,
        minutes,
        pressedAt: pressedAt.toISOString(),
      });
      setPending(queued);
      pendingRef.current = queued;
      toast.show({
        variant: "error",
        message:
          "No se ha podido terminar el otro paseo: se cerrará cuando vuelva la conexión. El tuyo, empiézalo entonces.",
      });
      try {
        await AsyncStorage.setItem(
          PENDING_STORAGE_KEY,
          serialisePending(queued),
        );
      } catch {
        // The queue in memory is what this session counts; see `stop`.
      }
    } finally {
      walkInFlight.current = false;
      setWalkBusy(false);
    }
  }, [shared, begin, toast]);

  /**
   * Stops the running walk. `asked` is set when the walk is somebody else's
   * and the dialog has been answered: see `pressStop`.
   */
  const stop = useCallback(
    async (asked?: { id: string; roleKnown: boolean }) => {
      if (!runningWalk || walkInFlight.current) return;
      // The dialog was about one walk; a reload under it may have closed that
      // one already, and this press is not about whatever runs now.
      if (asked && asked.id !== runningWalk.id) {
        setAttempt((n) => n + 1);
        return;
      }
      walkInFlight.current = true;
      setWalkBusy(true);
      try {
        // **One reading of the clock, held.** It is the hour the tutor pressed,
        // and it is what `outcome.minutes` is measured against — so a stop that
        // has to be queued stores that same instant rather than the clock as it
        // reads twelve seconds later, when the request finally gives up. See
        // `pressedAt` in `lib/pending.ts`.
        const pressedAt = new Date();
        const outcome = walkOutcome(
          new Date(runningWalk.occurred_at),
          pressedAt,
        );
        // **The rule is "untouched", not "under a minute".** A start and a stop
        // inside the same minute is a mis-tap and the honest record of a
        // mis-tap is nothing — but the live row is in the log as soon as the
        // reload lands, the sheet opens on it, and a note and stool chips can
        // be written into it immediately. Deleting that row would throw away
        // something the tutor typed, silently and with no way back. So a row
        // anybody has written on is closed at one minute instead: the smallest
        // length the column accepts, and honest about a walk that did happen.
        // The fetched row can be a save behind, so `writtenToId` stands in for
        // whatever the sheet has written that the row does not show yet.
        // `details` is `jsonb`, so it arrives as `Json` and needs the same cast
        // `eventDetail` makes.
        const details = runningWalk.details as Record<string, unknown> | null;
        // **Somebody else's walk is never deleted**: under a minute it is closed
        // at one, because it is not ours to erase (`sharedWalkMinutes`).
        const untouched =
          !asked &&
          !runningWalk.note &&
          Object.keys(details ?? {}).length === 0 &&
          writtenToId !== runningWalk.id;
        // **What this stop writes, which is the only thing the bar has to say
        // and now the only thing the queue has to carry.** `outcome.minutes`
        // for a close; one minute for a discard that had been written on, which
        // is closed at a minute rather than deleted for the reason above; and
        // nothing at all for a deleted row or an abandon, which add no minutes
        // — a bar that moved for them would be claiming a walk was saved when
        // none was. **Read once, above the write**: the error branch queues the
        // intent and the success branch draws it, and two readings of `outcome`
        // could come to disagree about which walk was being saved.
        //
        // **A walk that crossed midnight is saved as two**, cut there
        // (`midnightCut`): the row keeps its start and the minutes up to
        // midnight, and a new walk at 00:00 takes the rest, so each day's goal
        // counts what was walked on it. `added` is the row's own share.
        //
        // **Somebody else's is closed whole**, as «Empezar» over it closes it
        // (`sharedWalkMinutes`): the half after midnight would be a new row,
        // and a new row is authored by whoever writes it — «Paseo con» the
        // wrong person, or a row left behind when the close is refused.
        const cut =
          outcome.action === "close" && !asked
            ? midnightCut(new Date(runningWalk.occurred_at), pressedAt)
            : null;
        const added =
          outcome.action === "close"
            ? (cut?.before ?? outcome.minutes)
            : outcome.action === "discard" && !untouched
              ? 1
              : null;
        // **What the day on screen gains**, which is the other share when the
        // day on screen is the one the walk ran into.
        const shown = cut && dayKey(cut.at) === dayKey(day) ? cut.after : added;
        // **The half after midnight is written first.** If it fails, nothing
        // has been cut yet and the stop is queued whole — one walk across
        // midnight, every minute kept, as the app saved it before the cut
        // existed. The other order could lose that half for good: a row closed
        // at midnight whose second half never arrived.
        const second = cut
          ? await logEvent(runningWalk.pet_id, {
              kind: "walk",
              occurredAt: cut.at,
              durationMinutes: cut.after,
            })
          : null;
        // **Somebody else's walk closes conditionally**, through
        // `closeSharedWalk`: `0009` ignores a sitter's update on a row it did
        // not write *without an error*, and the unconditional `closeWalk` took
        // that silence for success — the walk was released here, its minutes
        // counted, and it came back running on the next read. A refusal keeps
        // it on screen and says so; so does a failure nobody can promise to
        // replay, because `replayStop` cannot tell the two apart either.
        let sharedError: string | null = null;
        if (asked && added !== null) {
          const shared = await closeSharedWalk(runningWalk.id, added);
          if (
            shared.outcome === "refused" ||
            (shared.outcome === "failed" && !asked.roleKnown)
          ) {
            toast.show({ variant: "error", message: shared.error ?? "" });
            keepDiaryOnFailedRead.current = true;
            setAttempt((n) => n + 1);
            setFailed((n) => n + 1);
            return;
          }
          sharedError = shared.outcome === "failed" ? shared.error : null;
        }
        const { error } = asked
          ? { error: sharedError }
          : second && second.error
            ? second
            : outcome.action === "discard"
              ? untouched
                ? await deleteEvent(runningWalk.id)
                : await closeWalk(runningWalk.id, 1)
              : outcome.action === "close"
                ? await closeWalk(runningWalk.id, added ?? outcome.minutes)
                : { error: null };
        if (error) {
          // **The walk was stopped; what is missing is the upload.** It used to
          // stay running so the tutor could press again, and the second press
          // wrote *that* hour — twenty minutes of lift and stairs went into the
          // record as walking. The toast and the shake stay, because the tutor
          // has to know there was no network, and the intent is kept with the
          // hour the phone recorded.
          //
          // **Its own sentence, not `error`'s**: that one ends in «Inténtalo
          // otra vez», and there is nothing left to press — the queue uploads
          // it by itself.
          toast.show({
            variant: "error",
            message:
              added === null
                ? "El paseo no ha llegado al minuto. Se borrará cuando vuelva la conexión."
                : "Paseo terminado. Se subirá cuando vuelva la conexión.",
          });
          // The intent is the write that just failed, said again: a close with
          // its minutes, or the delete a clean mis-tap gets. An abandon writes
          // nothing and so cannot arrive here.
          const intent: PendingStop =
            added === null
              ? {
                  kind: "delete",
                  id: runningWalk.id,
                  pressedAt: pressedAt.toISOString(),
                }
              : {
                  kind: "close",
                  id: runningWalk.id,
                  // The whole walk when its second half was not written.
                  minutes:
                    second?.error && outcome.action === "close"
                      ? outcome.minutes
                      : added,
                  pressedAt: pressedAt.toISOString(),
                };
          const queued = enqueueStop(pending, intent);
          setPending(queued);
          // The replay reads the queue from here, because it runs from
          // callbacks made before this press: see `pendingRef`.
          pendingRef.current = queued;
          // **Released, and its minutes change hands in the same commit.** The
          // live segment goes with `runningId`, and `walked` counts the queue,
          // so the bar is painted at the same width on both sides of this.
          setRunningId(null);
          // **Bumped here, in the run that clears `walkBusy`.** No `await`
          // separates this from the `finally` below, so the shake and the
          // control coming back from its spinner are one commit.
          setFailed((n) => n + 1);
          // **And the day is reloaded on the way out**, as a failed start does:
          // `withTimeout` abandons the request after twelve seconds and the
          // update may well have committed on the other side of it. The diary
          // is kept if that read fails too — a failed *action* is not a failed
          // *navigation*, and the rows on screen are what the day's minutes,
          // pending ones included, are counted from.
          keepDiaryOnFailedRead.current = true;
          setAttempt((n) => n + 1);
          // **Disk below the `set…` calls, for the reason `setClosed` sits
          // below its own `await`:** an `await` ends the window React coalesces
          // updates in, and a render committed in the middle would show the
          // walk released with nothing counting its minutes — the backwards
          // frame, for as long as the storage round trip takes.
          //
          // **The queue goes down before the note is cleared**, so a process
          // killed between the two leaves a walk that is queued and still
          // marked as running, which the running walk's read resolves, rather than one
          // that is neither. Both writes are best-effort, as everywhere else
          // here: the queue in memory is what this session counts.
          try {
            await AsyncStorage.setItem(
              PENDING_STORAGE_KEY,
              serialisePending(queued),
            );
          } catch {
            // Not worth a second failure on top of the one being reported.
          }
          try {
            await clearRunningWalk(petId);
          } catch {
            // See above.
          }
          return;
        }
        // Best-effort, as in `start`: if the flag outlives the walk, the row has
        // a length (or is gone) by the next load and the staleness effect drops
        // it.
        try {
          await clearRunningWalk(petId);
        } catch {
          // See above.
        }
        // **The row's id goes with the minutes**, because that is what makes
        // the animation fire once per close: two walks of the same length are
        // two animations, and a value check would swallow the second.
        //
        // **Below the `await`, and that is not tidiness.** It has to be set in
        // the same batch as `setAttempt`, because the gate the animation waits
        // on is "the rows answer the current request" and bumping `attempt` is
        // what shuts it. An `await` ends the window React coalesces updates in,
        // so recording the close above the storage write let a render commit
        // between the two: `attempt` not yet bumped, the gate open, and the
        // animation computed from the total from *before* this walk — which
        // then marks itself played and swallows the real one. **Measured**: on
        // the web the storage write resolves in a microtask and the batch held,
        // which is why every test passed over it; standing a 50 ms tick in for
        // the native module's round trip reproduced it exactly, with the close
        // firing at 59 of 60 minutes and drawing the previous walk's stretch
        // instead of the one that reached the goal.
        if (shown !== null) {
          setClosed({
            id: runningWalk.id,
            minutes: shown,
            // **The day before this walk joined it**, which is what lets the
            // bar draw the close without waiting for the reload: `walked` and
            // `walks` both count closed walks, and the one being announced is
            // not among them yet. The block cannot work this out for itself —
            // by the time it sees the close, whether its own total already
            // contains this walk depends on a request still in flight.
            before: { minutes: walked, walks },
            day: dayKey(day),
            pet: petId,
          });
        }
        setRunningId(null);
        setAttempt((n) => n + 1);

        // The same threshold the sheet's `onSaved` crosses, with simpler
        // arithmetic: a running walk contributes null to `walked`, so there is
        // no old value to take out before the new one goes in. `isToday` is what
        // stops a walk closed after midnight throwing confetti over a day nobody
        // is looking at.
        //
        // **The threshold is the top tier now, and it is read off the bar's own
        // scale.** A walk that merely reaches the goal turns the bar Aqua and
        // says so under it, and that is all it gets: see `CELEBRATED_TIER`.
        if (
          outcome.action === "close" &&
          isToday &&
          !celebrated &&
          tierReached(walked + (shown ?? 0), goal) === CELEBRATED_TIER
        ) {
          celebrate(CELEBRATION_TONES);
        }
      } finally {
        walkInFlight.current = false;
        setWalkBusy(false);
      }
    },
    [
      runningWalk,
      petId,
      writtenToId,
      toast,
      celebrate,
      isToday,
      goal,
      celebrated,
      pending,
      walked,
      walks,
      day,
    ],
  );

  /**
   * «Terminar paseo», which asks first when the walk is not ours.
   *
   * **A tap cut the other tutor's walk.** Once the screen has read it, the
   * control over somebody else's walk is a stop, and one press closed it with
   * nobody asked — noticed on 21-12-2026 with Laura out with Loki and the
   * button a thumb away. Ours still stop in one tap: the question is for the
   * walk the person holding the phone did not start, and it is the same
   * dialog «Empezar» raises over a stale screen. For a sitter it is also the
   * fix: `0009` would have ignored the close, and the dialog does not offer
   * it.
   */
  const pressStop = useCallback(async () => {
    if (!runningWalk || (me !== null && runningWalk.created_by === me)) {
      await stop();
      return;
    }
    if (walkInFlight.current) return;
    walkInFlight.current = true;
    setWalkBusy(true);
    try {
      await ask(runningWalk, "stop");
    } finally {
      walkInFlight.current = false;
      setWalkBusy(false);
    }
  }, [runningWalk, me, stop, ask]);

  if (petError && !pet) {
    return (
      <Screen center edges={["top"]}>
        <ErrorNote testID="home-pet-note" message={petError} />
        {/* **The result label is short and says only that the press did not
            work**, because the sentence above it already says why — and it is
            rewritten by the very read this button is waiting on, so by the
            time the alert shows, the reason on screen is the current one. */}
        <Button
          testID="home-retry"
          label="Reintentar"
          loadingLabel="Reconectando…"
          errorLabel="Sigue sin cargar"
          onPress={reload}
        />
      </Screen>
    );
  }

  // Only the pet is fatal to the whole screen: without it there is no day to
  // show. The log has its own waiting state below, inside the shape it will
  // fill, so the header a tutor just used stays under their thumb.
  if (!pet) return <LoadingScreen />;

  /**
   * The log as it is drawn: the day's entries with the plan's meals and the
   * doses still standing among them, each at the height of its planned hour.
   * The minutes above go on counting `events` alone.
   */
  const settled = settleDoses(doses ?? [], events, dayKey(day));
  const logRows = mergeLog(settled.events, tomas ?? [], settled.rows);
  /**
   * **The log waits for the meals only where drawing without them would be
   * taken back a moment later.** An empty day would say «Todavía no hay nada
   * registrado» and then swap it for two checks; a pet known to have a plan
   * would draw its entries and then push them apart. A day with entries, for
   * a pet nobody knows a plan for yet, draws at once — that is every pet
   * without a plan, and the first paint of the session.
   */
  const mealsPending =
    tomas === null && (events.length === 0 || expectingMeals);
  /** The doses, on the same terms. */
  const dosesPending =
    doses === null && (events.length === 0 || expectingDoses);
  /**
   * The birthday's own line: the cake the calendar marks the day with, and
   * the one sentence that says how old.
   *
   * It used to live in the empty state alone, which a pet with a plan never
   * shows. It opens the log's box now on any birthday, entries or none — the
   * header says whose day it is, and this is the only place that says the
   * years.
   */
  const birthdayLine =
    birthdayYears !== null && birthdayYears > 0
      ? `${pet.name} cumple ${birthdayYears} ${birthdayYears === 1 ? "año" : "años"}`
      : null;
  /** An hour in the reader's format, for the meals' column: see `MealEntry`. */
  const timeSample = formatTimeOfDay(
    new Date(2000, 0, 1, 10, 0),
    settings.timeFormat,
  );
  const pressMealCircle = async (toma: Toma) => {
    const outcome = await tickMeal(toma);
    if (outcome === "open-sheet") setMealOpen(toma);
    else if (outcome !== "done") {
      toast.show({ variant: "error", message: outcome.error });
    }
  };

  /**
   * Writes a dose down, and says whether this press is what wrote it.
   *
   * **The day is read again as the hook reads the doses**, since
   * `settleDoses` believes either read.
   */
  const markDose = async (dose: Dose, at: Date, note: string | null) => {
    const { error, already, conflict } = await giveDose(dose, at, note);
    if (error) {
      toast.show({ variant: "error", message: error });
      return false;
    }
    setAttempt((n) => n + 1);
    if (!conflict) return true;
    // Said, unlike a meal's: whoever arrives second may have given another.
    const when = already
      ? ` a las ${formatTimeOfDay(new Date(already.occurred_at), settings.timeFormat)}`
      : "";
    toast.show({ variant: "warning", message: `Ya estaba apuntada${when}` });
    setDoseOpen(null);
    return false;
  };
  const correctDose = (event: PetEventRow) =>
    setEditing({ kind: "medication", event });
  /** **Never takes a dose back**: a given one opens its entry. */
  const pressDoseCircle = (dose: Dose) => {
    if (dose.given) correctDose(dose.given);
    else if (dose.pending) return;
    else if (doseTap(dose, new Date()) === "sheet") setDoseOpen(dose);
    else void markDose(dose, new Date(), null);
  };
  /**
   * The day the entry's sheet writes to. **A dose's is its own**: the row of
   * one given past midnight is opened from the day before.
   */
  const editingDay =
    editing?.event?.medicine_id != null
      ? new Date(editing.event.occurred_at)
      : day;

  /**
   * «Terminar con esta toma», for the entry open in the sheet: null where
   * there is nothing to offer.
   */
  const endingCourse = (() => {
    const event = editing?.event;
    const medicine = medicines?.find((one) => one.id === event?.medicine_id);
    const role = roleRead?.petId === petId ? roleRead : null;
    if (!medicine || !petId || !role) return null;
    if (role.role === "sitter" || role.role === "relative") return null;
    // An entry that answers a course carries both.
    const at = {
      day: event?.dose_day as string,
      slot: event?.dose_slot as number,
    };
    if (!canEndAt(medicine, at)) return null;
    return async () => {
      const { error } = await endMedicine(medicine, petId, today, at);
      if (error) {
        toast.show({ variant: "error", message: error });
        rereadDoses();
        return false;
      }
      setEditing(null);
      rereadDoses();
      toast.show({ variant: "success", message: "Medicación terminada" });
      return true;
    };
  })();

  /**
   * **The birthday takes the headline over "Hoy" or the weekday.**
   *
   * Once a year the day has a name worth more than the one it would otherwise
   * carry, and nothing is lost: the line underneath still gives the date, and
   * the log's own title still says whether it is today. On the day the animal
   * was actually born there is no birthday yet, so it says that instead.
   */
  const headline =
    birthdayYears === null
      ? formatDayHeadline(day, today)
      : birthdayYears === 0
        ? `${pet.name} nació este día`
        : `Cumpleaños de ${pet.name}`;
  /**
   * **The emoji is ornament, so it is shown and not spoken.**
   *
   * Same split the onboarding headline and the activity hint already make: a
   * reader announcing "tarta de cumpleaños, cara de fiesta" describes the
   * decoration instead of the day. It also sidesteps The No-Glyph Rule rather
   * than breaking it — the rule bans a character standing in for an *icon*,
   * and nothing here depends on these two: strip them and the headline still
   * says everything.
   */
  const headlineShown =
    birthdayYears !== null && birthdayYears > 0
      ? `🎂 ${headline} 🎉`
      : headline;

  /**
   * Whether the sheet is open on the walk this device has running.
   *
   * Worked out once, because three things have to agree on it: how the sheet
   * reads the row's lone time (`timeMeans`), whether it lets the times be
   * changed (`running`), and whether a save counts as a write to the walk
   * `stop` is about to judge (`writtenToId`).
   */
  const editingRunning =
    editing !== null &&
    editing.event !== null &&
    editing.event.id === runningWalk?.id;

  return (
    <Screen
      scroll
      edges={["top"]}
      // The gesture everybody already knows, on the one screen where the
      // measured problem is: a diary that may be behind what the other phone
      // wrote. Salud and the ficha do not get it — they are not what goes
      // stale while the app sits in a pocket.
      onRefresh={refresh}
      refreshing={refreshing}
      refreshTestID="home-refresh"
      overlay={(position) => (
        <Fab
          testID="home-add"
          position={position}
          label="Añadir un registro"
          actions={ORDER.map((kind) => ({
            key: kind,
            testID: `home-add-${kind}`,
            label: KINDS[kind].label,
            icon: KINDS[kind].icon,
            onPress: () => setEditing({ kind, event: null }),
          }))}
        />
      )}
    >
      {/* **The header is the control.** It was a title; navigating between
          days is the one thing this screen could not do, and the date is
          where a person reaches for it. Two lines still, so the rhythm holds:
          the headline names the day the way somebody would say it, the line
          below gives the date. */}
      <View className="mb-8 flex-row items-center justify-between">
        <DayStep
          testID="home-prev-day"
          icon={ChevronLeft}
          label="Día anterior"
          onPress={() => setDay((d) => shiftDays(d, -1))}
        />

        <Pressable
          testID="home-day"
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          accessibilityLabel={`${headline}, ${formatDayDate(day)}. Elegir otro día`}
          style={{ minHeight: TOUCH_TARGET }}
          className="flex-1 items-center justify-center active:opacity-70"
        >
          {/* **The ornament is in the string, not beside it.** A separate
              icon plus its gap took the phrase past the width between the two
              arrows and broke the exact line it decorated; inside the text it
              is just two more characters, and `text-balance` gets to split
              the whole thing evenly rather than leaving one word alone on the
              second line.

              **Two lines is the ceiling, measured in pixels rather than
              characters.** "Cumpleaños de Silver Odinsonn" is a real name and
              a real two-liner, and a longer one truncates at the end of the
              second line instead of reaching a third — which is the right
              limit, because a character cap would cut the same name on a
              phone where it fitted. `text-balance` is dropped by the native
              compiler (see AvatarEditor), so on the device the split is
              whatever the line breaker does; on the web it is even. */}
          <Text
            testID="home-title"
            accessibilityRole="header"
            accessibilityLabel={headline}
            numberOfLines={2}
            className="text-center text-2xl text-balance text-text-primary"
          >
            {headlineShown}
          </Text>
          <View className="flex-row items-center gap-2">
            <Text testID="home-date" className="text-text-tertiary">
              {formatDayDate(day)}
            </Text>
            <CalendarDays size={14} color={colors.textMuted} />
          </View>
        </Pressable>

        {/* No future: there is nothing to log about a day that has not
            happened, so the forward step stops at today rather than offering
            an empty screen. */}
        <DayStep
          testID="home-next-day"
          icon={ChevronRight}
          label="Día siguiente"
          disabled={isToday}
          onPress={() => setDay((d) => shiftDays(d, 1))}
        />
      </View>

      {/* **The measure waits in its own shape too.** Leaving the previous
          day's "2h 30m en 3 paseos" over a header that already says "Ayer"
          is the same lie the log used to tell, in fewer words and larger
          type. */}
      {loading ? (
        <View testID="home-goal-skeleton" className="mb-8">
          <View className="mb-2">
            <Skeleton width="58%" height={16} />
          </View>
          {goal !== null ? <Skeleton width="100%" height={4} /> : null}
        </View>
      ) : (
        <GoalBlock
          testID="home-goal"
          walked={measured}
          petName={pet.name}
          // Additive: the measure goes on reading `measured`, and this is the
          // same day cut into the walks it came in, for the marks on the bar.
          walkMinutes={walkMinutes}
          goalMinutes={goal}
          durationFormat={settings.durationFormat}
          walkingSince={liveSince}
          // **The stop spans the gap between the write and the reload.**
          // `walkingSince` is read from the row, so it is null until the day
          // refetch answers — a gap bounded by the request timeout, not by a
          // frame. Withholding both controls there takes the most-pressed
          // thing on the screen away the instant it is pressed, over a
          // measure still showing the old number, which reads as "it didn't
          // work" — the exact impression writing before the state changes
          // exists to avoid. For a reader it is worse: the label turning into
          // "Terminar paseo" is the only confirmation the start landed, and
          // removing the control drops focus and says nothing. So it renders
          // disabled across the gap. `stop` early-returns without a row, so
          // offering it before one arrives is safe; `isToday` is what keeps a
          // day reached with the arrows free of it, and a walk running past
          // midnight keeps its stop through `walkingSince`.
          // **And across the read of the device's note** (`walkChecked`): the
          // control stays where it is, disabled, instead of offering Empezar
          // over a walk nobody has asked the device about yet.
          busy={
            walkBusy ||
            (isToday && !walkChecked) ||
            (isToday && runningId !== null && !walkingSince)
          }
          onStart={isToday && !runningId ? start : undefined}
          onStop={
            walkingSince || (isToday && runningId !== null)
              ? () => {
                  void pressStop();
                }
              : undefined
          }
          // **The close animates on the tap, and the gate that made it wait
          // is gone.** It used to be held until `fresh` — "the rows on screen
          // answer the current request" — because the animation was computed
          // by *subtracting* the closed minutes from a total that might or
          // might not already contain them, so it needed the reload to know
          // which. Those 400 ms of waiting were the hole the tutor filmed:
          // the live segment unmounts on the tap and the bar spent the gap
          // telling the truth of a minute ago. The close now carries the
          // total it started from, so both ends of the fill are known the
          // moment the server says yes and nothing has to be waited for. The
          // day it belongs to is still checked, and that is settled above:
          // `closed` is dropped as the day in view leaves it — **and as the
          // pet does**, which is the half added when a second dog became
          // possible, because a switch deliberately keeps the day and would
          // otherwise have replayed one dog's close over the other's bar.
          //
          // **Masked by a hand edit, so the block is only ever told one
          // thing.** The two are one decision — what this phone last did to
          // the day's minutes — and the block keeps one `answered` id, so
          // handing it both would be handing it a precedence it has no way
          // to resolve. Which of the two is the newer is settled where
          // `edited` is declared.
          justClosed={
            closed && edited === null
              ? {
                  id: closed.id,
                  minutes: closed.minutes,
                  before: closed.before,
                }
              : null
          }
          // **The other three ways the minutes change, and the same rule.**
          // Up is the close's own ceremony, down is the journey back; which
          // of the two is `editMotion`'s decision, taken on the sign and not
          // on the action, for the reason a wrong one does not throw.
          justEdited={
            edited
              ? { id: edited.id, before: edited.before, after: edited.after }
              : null
          }
          failed={failed}
        />
      )}

      {/* **Above the treatments**: what he has, before what he was given. The
          treatments' rules otherwise — absent while unread, on a day with
          none and after a failed read. */}
      {dayIllnesses.length > 0 ? (
        <Group testID="home-illnesses" title="Enfermedades">
          {dayIllnesses.map((row) => (
            <IllnessEntry
              key={row.id}
              row={row}
              onPress={() => router.push(`/health?illness=${row.id}`)}
            />
          ))}
        </Group>
      ) : null}

      {/* **TRATAMIENTOS: context for reading the day, not an entry in it.**
          A day with less activity than usual only connects to the vaccine that
          left the dog drowsy if both are on screen at once — so this sits
          between the day's measure (the goal block above) and the day's
          stream (the log below), where it is read before the entries it
          explains, rather than appended after them where it is read last, if
          at all. The log reads forwards and everything in it has an hour; an
          hourless row inside it was always a guest, and it is the reason the
          section is a sibling and not a foot.

          **A section of its own, so it owns its own states.** Nothing is
          drawn while the treatments are still unread, and nothing on a day
          that has none: absent, not empty — an empty section would announce
          a heading over a blank. They are one read held for every day, so
          this is only ever a wait on the first visit. The log below neither
          waits for it nor knows about it. The rows are read-only and lead out
          of the screen (the chevron says so): see `TreatmentEntry`.

          **A failed read draws nothing here: no heading, no line, no button.**
          The read is the pet's whole history and the day only filters it, so
          a failure is about the list, not about this day. A message in this
          section would read as "for this day", and it would follow the tutor
          across every day they paged to — including the ~96% that have
          nothing here at all. The log already says what matters: a treatments
          read fails when the connection is gone, and then the events read
          failed too, so the log shows its own error with its own Reintentar
          directly below, and that Reintentar re-reads these as well. Nothing
          needs a button of its own for recovery either: the read runs on tab
          focus, so leaving for Salud and coming back retries it.

          The residual is accepted, not hidden. Events landing while the
          treatments read fails — a server hiccup rather than an outage — on
          one of the roughly sixteen days a year that have a treatment, show
          nothing and say nothing until the next focus. */}
      {dayTreatments.length > 0 && !treatments?.error ? (
        <Group testID="home-treatments" title="Tratamientos">
          {dayTreatments.map((row) => (
            <TreatmentEntry
              key={row.id}
              row={row}
              onPress={() => router.push(`/health?treatment=${row.id}`)}
            />
          ))}
        </Group>
      ) : null}

      {/* **The log waits for the events and for nothing else.** The treatments
          are a second request on their own schedule, bounded by the same
          twelve-second timeout as everything else, and putting them in front
          of the first paint meant a day whose entries landed in 300ms could
          sit in its skeleton for twelve seconds — and, worse, an events
          failure would wait behind them instead of offering its Reintentar.
          The rows paint as they arrive.

          The waiting state fills the slots the rows will fill: see
          `LogSkeleton`. The title is the real word, because it is true before
          the rows land. */}
      {loading || (logError === null && (mealsPending || dosesPending)) ? (
        <Group testID="home-log-skeleton" title="Registro">
          <LogSkeleton />
        </Group>
      ) : logError ? (
        <Group testID="home-log-error">
          <ErrorNote testID="home-log-note" message={logError} />
          <View className="mb-5">
            <Button
              testID="home-log-retry"
              label="Reintentar"
              loadingLabel="Reconectando…"
              // See the screen's own Reintentar above: the reason is the line
              // of text directly over this button.
              errorLabel="Sigue sin cargar"
              onPress={reload}
            />
          </View>
        </Group>
      ) : logRows.length === 0 ? (
        <Group testID="home-empty">
          {/* A past day is not still going, so it cannot say "todavía" — and
              on a birthday the emptiest moment of the day is the one worth
              saying something warm in.

              **Still here for a pet with no plan.** A household that never
              filled one in logs its meals by hand from the floating action,
              and a day with nothing in it opens on this, as it always did. */}
          {birthdayLine ? (
            <BirthdayLine text={birthdayLine} className="mb-2" />
          ) : (
            <Text className="mb-2 font-semibold text-text-primary">
              {isToday
                ? "Todavía no hay nada registrado"
                : "Ese día no se apuntó nada"}
            </Text>
          )}
          <Text className="mb-5 text-balance text-text-tertiary">
            {birthdayYears !== null && birthdayYears > 0
              ? isToday
                ? "Nada registrado aún. ¿Un paseo por la playa 🏖️ o montaña ⛰️ para celebrarlo?"
                : "No hay registros de este día."
              : isToday
                ? `Cuando pasees con ${pet.name} o coma algo, apúntalo aquí y lo recordaré.`
                : "Aún puedes registrar actividades para este día."}
          </Text>
        </Group>
      ) : (
        <Group
          testID="home-log"
          // "de hoy" only when it is: the header already names the day, and a
          // title reading "hoy" over Tuesday's entries contradicts it.
          title={isToday ? "Registro de hoy" : "Registro"}
        >
          {birthdayLine ? <BirthdayLine text={birthdayLine} /> : null}
          {logRows.map((row) =>
            row.type === "event" ? (
              <Entry
                key={row.event.id}
                event={row.event}
                running={row.event.id === runningWalk?.id}
                pending={pendingById.get(row.event.id) ?? null}
                walkers={walkers}
                onPress={() =>
                  setEditing({
                    kind: row.event.kind as EventKind,
                    event: row.event,
                  })
                }
              />
            ) : row.type === "toma" ? (
              <MealEntry
                key={`toma-${row.toma.slot}`}
                toma={row.toma}
                line={tomaLine(row.toma, {
                  past: !isToday,
                  nowMinutes: mealClock,
                })}
                timeSample={timeSample}
                onTick={() => void pressMealCircle(row.toma)}
                // A press still on its way to the server has no mark to open
                // yet: the row waits for the read that follows it.
                onPress={() => {
                  if (!row.toma.pending) setMealOpen(row.toma);
                }}
              />
            ) : (
              <DoseEntry
                key={`dose-${row.dose.medicineId}-${row.dose.slot}`}
                dose={row.dose}
                state={doseState(
                  row.dose,
                  { past: !isToday, nowMinutes: doseClock },
                  settings.timeFormat,
                )}
                timeSample={timeSample}
                onTick={() => pressDoseCircle(row.dose)}
                onPress={() => {
                  if (row.dose.given) correctDose(row.dose.given);
                  else if (!row.dose.pending) setDoseOpen(row.dose);
                }}
              />
            ),
          )}
        </Group>
      )}

      {/* Room for the floating action to sit over nothing. Without it the last
          entry of a full day hides under the button that added it. */}
      <View style={{ height: FAB_CLEARANCE }} />

      {picking ? (
        <Sheet
          anchor="top"
          onClose={() => setPicking(false)}
          testID="home-calendar"
          scrimTestID="home-calendar-scrim"
        >
          {/* **The door to the search, not the search.** Finding an entry by
              its words is a separate tool (PRODUCT.md, 10-09-2026); the
              calendar hosts only the way in, because it is already where
              somebody goes to find a day. */}
          <NavRow
            testID="calendar-search"
            label="Buscar en el diario"
            icon={Search}
            onPress={() => {
              setPicking(false);
              router.push("/search");
            }}
          />
          <MonthCalendar
            // The window's events and the treatments inside it, and nothing
            // at all until the window has answered: `marksForMonths` owns
            // both halves of that rule and is tested on them.
            marks={marksForMonths(
              marked,
              treatments?.rows ?? [],
              illnesses,
              today,
              MARKED_MONTHS,
              medicines && courseDays(medicines),
            )}
            vaccines={vaccineDays(treatments?.rows ?? [])}
            goalMinutes={goal}
            value={day}
            maxDate={today}
            birthDate={pet.birth_date}
            error={marksFailure}
            onSelect={pickDay}
            onToday={goToToday}
          />
        </Sheet>
      ) : null}

      {editing ? (
        <EntrySheet
          kind={editing.kind}
          event={editing.event}
          day={editingDay}
          // **Named whenever it is not the page's, today included**: with
          // nothing said, the sheet reads as writing to the day behind it.
          dayLabel={
            dayKey(editingDay) !== dayKey(day)
              ? `${formatDayHeadline(editingDay, today)}, ${formatDayDate(editingDay)}`
              : isToday
                ? null
                : `${headline}, ${formatDayDate(day)}`
          }
          onClose={() => setEditing(null)}
          onSaved={(walkMinutes, removed) => {
            /**
             * What the entry weighed before the press and what it weighs
             * after it, in minutes. Both the confetti's threshold and the
             * bar's movement are read off this one pair, so they cannot
             * come to disagree about what just happened to the day.
             */
            const was = editing.event?.duration_minutes ?? null;
            const wasMinutes = was ?? 0;
            const nowMinutes = removed ? 0 : (walkMinutes ?? 0);

            // **The goal is a threshold, and this is the entry that crossed
            // it.** Now that the bar no longer flashes green, the moment it
            // is reached has nothing to mark it, and a bar quietly changing
            // hue is not a moment. So the confetti — which used to fire once
            // in an account's life, on registering the animal — fires again
            // here, at most once a day.
            //
            // The arithmetic is exact rather than a re-sum: `walked` already
            // counts the entry being edited, so its old minutes come out
            // before the new ones go in. A non-walk contributes null on both
            // sides and cannot cross anything. `!celebrated` is what keeps a
            // second walk on an already-doubled day quiet.
            //
            // **Only on the day you are in.** Backfilling a forgotten
            // Tuesday is bookkeeping, and a week of catch-up entries firing
            // a week of confetti would be a party for paperwork. The cost is
            // a walk logged after midnight, which lands on "Ayer" and gets
            // nothing; that is the narrower mistake of the two.
            const crossed =
              isToday &&
              !celebrated &&
              tierReached(walked - wasMinutes + nowMinutes, goal) ===
                CELEBRATED_TIER;

            /**
             * The day as the bar should now read it, for the animation and
             * for nothing else.
             *
             * **The count is the rows' own rule and not a guess.**
             * `walkCount` counts exactly the rows `walkedMinutes` adds up,
             * so a walk with no length is no walk to the measure; the two
             * sides below ask that same question of the entry before and
             * after the press, which is why a walk written with only a
             * DESDE adds minutes to neither.
             */
            const after: Walked = {
              minutes: walked - wasMinutes + nowMinutes,
              walks:
                walks -
                (was === null ? 0 : 1) +
                (!removed && walkMinutes !== null ? 1 : 0),
            };

            // **Four gates, and each one is a way of saying the same
            // thing: animate only what this tutor has just done to minutes
            // this screen actually knows.**
            //
            // `fresh` — the rows on screen answer the current request, so
            // `walked` is the day and not the day before the last reload.
            // `measured` — a failed read is not a total, and a journey from
            // a number nobody could read is a journey from nowhere.
            // No walk running — the bar's edge then counts live minutes the
            // edit never touched, so a stretch drawn between two *recorded*
            // totals would begin and end somewhere the bar is not. It jumps
            // there, as it did before any of this.
            // And the minutes have to have moved: saving a meal, or a walk
            // whose duration came back unchanged, is not a change to the
            // bar — and announcing it would drop a close's hold mid-flight.
            if (
              fresh &&
              measured !== null &&
              walkingSince === null &&
              after.minutes !== walked
            ) {
              setEdited({
                // `attempt` is bumped by every action on this screen and
                // never reused, which is all an id has to be: two edits of
                // the same size are two animations, and a value check would
                // swallow the second.
                id: `edit-${attempt}`,
                before: { minutes: walked, walks },
                after,
                overClose: closed?.id ?? null,
                day: dayKey(day),
                pet: petId,
              });
            }

            // A save on the running walk is a write the fetched row does not
            // show yet: see `writtenToId`.
            if (editingRunning && editing.event) {
              setWrittenToId(editing.event.id);
            }
            setEditing(null);
            setAttempt((n) => n + 1);
            // A dose is read twice, as an entry and as its course's answer.
            if (editing.event?.medicine_id != null) rereadDoses();
            if (crossed) celebrate(CELEBRATION_TONES);
          }}
          onFailed={(message) => toast.show({ variant: "error", message })}
          petId={pet.id}
          onEndCourse={endingCourse}
          timeMeans={editingRunning ? "start" : "end"}
          running={editingRunning}
        />
      ) : null}
      {mealOpen ? (
        <MealSheet
          toma={mealOpen}
          petId={pet.id}
          day={dayKey(day)}
          dayLabel={isToday ? null : `${headline}, ${formatDayDate(day)}`}
          onClose={() => setMealOpen(null)}
          onSaved={() => {
            setMealOpen(null);
            rereadMarks();
          }}
          onFailed={(message) => toast.show({ variant: "error", message })}
        />
      ) : null}
      {doseOpen ? (
        <DoseSheet
          dose={doseOpen}
          dayLabel={isToday ? null : `${headline}, ${formatDayDate(day)}`}
          onClose={() => setDoseOpen(null)}
          onSave={async (at, note) => {
            const saved = await markDose(doseOpen, at, note);
            if (saved) setDoseOpen(null);
            return saved;
          }}
        />
      ) : null}
      {shared ? (
        <Sheet onClose={() => setShared(null)} testID="shared-walk">
          <Text
            testID="shared-walk-title"
            accessibilityRole="header"
            className="mb-3 font-bold text-lg text-text-primary"
          >
            {sharedWalkTitle({
              name:
                shared.name ?? walkers[shared.walk.created_by ?? ""] ?? null,
              mine: me !== null && shared.walk.created_by === me,
              petName: pet.name,
              since: new Date(shared.walk.occurred_at),
              format: settings.timeFormat,
            })}
          </Text>
          <Text
            testID="shared-walk-body"
            className="mb-6 text-base text-text-secondary"
          >
            {!shared.canClose
              ? "Solo quien lo empezó o un tutor puede terminarlo."
              : shared.then === "begin"
                ? "Si lo paras, se apunta entero hasta ahora y empieza el tuyo."
                : "Si lo paras, se apunta entero hasta ahora."}
          </Text>
          {/* **The reverse of `FormActions`, on purpose.** The bottom right
              corner is where the thumb rests, and here the mis-tap that costs
              something is stopping somebody else's walk, which cannot be
              undone; on a form it is Cancelar. */}
          <View className="flex-row gap-3">
            {shared.canClose ? (
              <View className="flex-1">
                <Button
                  testID="shared-walk-close"
                  variant="primary"
                  label={shared.then === "begin" ? "Parar y salir" : "Parar"}
                  onPress={() => {
                    if (shared.then === "begin") {
                      void closeAndBegin();
                      return;
                    }
                    setShared(null);
                    void stop({
                      id: shared.walk.id,
                      roleKnown: shared.roleKnown,
                    });
                  }}
                />
              </View>
            ) : null}
            <View className="flex-1">
              <Button
                testID="shared-walk-keep"
                variant="secondary"
                label={shared.canClose ? "Que siga" : "Vale"}
                onPress={() => setShared(null)}
              />
            </View>
          </View>
        </Sheet>
      ) : null}
    </Screen>
  );
}

/**
 * The birthday's line in the log's box: the calendar's cake, and the years.
 *
 * **The cake is ornament and is not pressed.** The reader is told the
 * sentence and not the glyph, the split the header's emojis already make; the
 * cake that throws the confetti again is the profile's. Violet because that
 * is the colour the calendar draws this same day's cake in.
 */
function BirthdayLine({
  text,
  className = "mb-5",
}: {
  text: string;
  className?: string;
}) {
  return (
    <View
      testID="home-birthday"
      className={`flex-row items-center gap-2 ${className}`}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <Cake size={20} strokeWidth={2} color={colors.accentFocus} />
      </View>
      <Text className="shrink font-semibold text-text-primary">{text}</Text>
    </View>
  );
}

/**
 * A treatment in the day's TRATAMIENTOS section: read here, written in Salud.
 *
 * **Three lines, each its own: the name, the kind, the next date.** One line
 * of "Desparasitación (Int.) · próxima 12 ene 2027" wrapped on the phone and
 * left "2027" alone on a second line — the one number the tutor reads the row
 * for. The kind stays, because more treatment types are coming and dropping
 * information to fix a wrap is the wrong trade; and `text-wrap: balance` is no
 * way out, since the native CSS compiler discards it (it works in the browser
 * and does nothing on the device). A deliberate break is the only fix that
 * holds on both, and it is the same on every row, so a column of them reads as
 * a column.
 *
 * **No hour, so the left column is the kind's glyph alone.** `administered_on`
 * is a date and nobody wrote a time down; a clock reading here would be
 * invented, which is a lie in a product whose promise is that the record is
 * true. The glyph is the kind's own from Salud's history, so the row reads as
 * the same thing in both places.
 *
 * **The glyph wears amber, the colour of the ring this day carries on the
 * calendar.** The calendar folds treatments into its medication mark, and the
 * log's rule since v0.8 is that a calendar hue is worn by the row that put it
 * there. It is not the scarce accent — that is spent on three things this
 * does not touch — and no meaning rests on the colour: the row names its kind.
 *
 * **A chevron, because tapping it leaves.** The timed rows open a sheet over
 * the diary; this one opens Salud on the treatment's own sheet, and it is the
 * only place a correction can be made, so the row says it is a door rather
 * than a form.
 */
function TreatmentEntry({
  row,
  onPress,
}: {
  row: PetTreatmentRow;
  onPress: () => void;
}) {
  const { title, kind, next } = describeTreatment(row);
  const Glyph = TREATMENT_ICONS[row.kind as TreatmentKind];

  return (
    <Pressable
      testID={`home-treatment-${row.id}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, kind, next].filter(Boolean).join(", ")}
      accessibilityHint="Ábrelo en Salud para corregirlo o borrarlo"
      style={{ minHeight: TOUCH_TARGET }}
      className="mb-5 flex-row items-start gap-3 active:opacity-70"
    >
      <View
        className="shrink-0 pt-0.5"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        {Glyph ? (
          <Glyph size={18} strokeWidth={2} color={colors.warning} />
        ) : null}
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-semibold text-text-primary">{title}</Text>
        {kind ? <Text className="text-text-secondary">{kind}</Text> : null}
        {next ? <Text className="text-text-secondary">{next}</Text> : null}
      </View>
      <View
        className="shrink-0 self-center"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <ChevronRight size={18} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

/**
 * An illness on the day it started: `TreatmentEntry`'s shape, in the
 * incident's red, with the first three lines of what the vet said.
 *
 * Read-only like it: the whole schedule is in its sheet, in Salud.
 */
function IllnessEntry({
  row,
  onPress,
}: {
  row: PetIllnessRow;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={`home-illness-${row.id}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={row.title}
      accessibilityHint="Ábrela en Salud para leerla entera"
      style={{ minHeight: TOUCH_TARGET }}
      className="mb-5 flex-row items-start gap-3 active:opacity-70"
    >
      <View
        className="shrink-0 pt-0.5"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <ILLNESS_ICON.icon
          size={18}
          strokeWidth={2}
          color={ILLNESS_ICON.tone}
        />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-semibold text-text-primary">{row.title}</Text>
        {row.description ? (
          <Markdown
            text={row.description}
            className="text-text-secondary"
            compact
            lines={3}
          />
        ) : null}
      </View>
      <View
        className="shrink-0 self-center"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <ChevronRight size={18} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

/**
 * One line of the day, and the way back into it.
 *
 * **The kind is drawn as well as named**, under the time, with the same icon
 * the action that created it carries. Four kinds in one list read as one
 * undifferentiated column when only a word separates them, and the glance this
 * screen is built for is a glance rather than a read.
 *
 * The whole row is the target, because the row is what the tutor is thinking
 * about. It opens the sheet it was created from — which is also where its
 * delete lives: a delete in the list is a mis-tap waiting for a scroll.
 *
 * **A stop that has not reached the server yet is marked, and the row is
 * otherwise an ordinary row.** It says its length like any other — the length
 * the queue is holding, since the server has none — because the tutor stopped
 * this walk and a row still reading `En marcha` would be a lie about an act
 * they performed. The mark says the only thing that is actually outstanding:
 * the upload.
 *
 * **The glyph goes in front of the title, not at the right edge.** The right
 * edge is where the stool marks live, and those speak about the *walk*; this
 * one speaks about the *record*. Against the title it reads as a property of
 * the row rather than a fact about the animal.
 *
 * **Nothing else changes tone, and there is no aged state.** Dimming the row
 * was drawn and dropped on a measurement — it needed the time at `text-muted`,
 * which is 3.96:1 and fails AA, and lifting it to `text-tertiary` left a step
 * of 17.19:1 → 12.68:1 that exists in the table and not on the screen. A
 * six-hour amber escalation was drawn and dropped too: the problem is that it
 * has not synced, not since when.
 *
 * **An icon is never a reason**, so the word is in the accessible name:
 * `no sincronizado`. It is the most technical string in the app and that is
 * deliberate — it is spoken aloud, and there it matters more that a tutor
 * knows an upload is outstanding than that the sentence sounds like the
 * household.
 */
function Entry({
  event,
  onPress,
  running = false,
  pending = null,
  walkers,
}: {
  event: PetEventRow;
  onPress: () => void;
  /**
   * First names by author id. **A walk is titled after whoever logged it**,
   * «De paseo con Mikel» while it runs and «Paseo con Mikel» after, for every
   * reader; with no name it stays «Paseo». See `walkTitle`.
   */
  walkers: Readonly<Record<string, string>>;
  /** The walk this device has open: no length yet, and it is still going. */
  running?: boolean;
  /**
   * The stop this device is holding for this row, if it is holding one.
   *
   * It arrives from the day rather than being looked up here, because the
   * day's total is summed from the same list: see `pendingById`.
   */
  pending?: PendingStop | null;
}) {
  const { settings } = useSettings();
  const reduceMotion = useReducedMotion();
  const spec = KINDS[event.kind as EventKind];
  // The reading side, so both formats are the tutor's. The sheet below keeps
  // 24-hour times, because that is the only form a number pad can express.
  const time = formatTimeOfDay(
    new Date(event.occurred_at),
    settings.timeFormat,
  );
  // **A running walk says "En marcha" and nothing else.** The goal block owns
  // the clock and ticks it on its own; a second counter here would only
  // refresh when this screen re-rendered, and the two would disagree.
  //
  // **A pending close states the queue's minutes**, because the row has none:
  // the server never heard the close. `spec.describe` would read the row's
  // null and say nothing, leaving a stopped walk with a blank where its
  // length belongs. A pending *delete* carries no minutes and gets nothing,
  // which is the same silence the day's total keeps about it.
  const described = running
    ? "En marcha"
    : pending?.kind === "close"
      ? formatDuration(pending.minutes, settings.durationFormat)
      : spec?.describe(event, settings.durationFormat);
  const stools = readStools(event.details);
  const Icon = spec?.icon;
  const title = walkTitle(event, walkers, running) ?? spec?.label ?? event.kind;
  /** An entry that answers a course's dose. */
  const given = event.medicine_id != null;

  return (
    <Pressable
      testID={`home-entry-${event.id}`}
      onPress={onPress}
      accessibilityRole="button"
      // **`no sincronizado` goes last, though the glyph goes first.** The
      // mark leads visually because the eye needs somewhere to catch; a
      // sentence that opened on the exception would announce the fault before
      // naming the thing it is about. Said after the walk's own facts, it
      // reads as what it is: a note about this record.
      accessibilityLabel={[
        title,
        time,
        described,
        describeStools(stools),
        given ? "dada" : null,
        pending ? "no sincronizado" : null,
      ]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint="Ábrelo para corregirlo o borrarlo"
      style={{ minHeight: TOUCH_TARGET }}
      className="mb-5 flex-row items-start gap-3 active:opacity-70"
    >
      {/* **Sized to its content, not to a number.** A fixed 80dp was measured
          wrong in both directions: 27dp of slack for "09:00" and too narrow
          for "12:05 p.m." at font_scale 1.3, where five characters already
          take 53dp. Sizing to the content grows with the font scale for free.
          **It only keeps the titles aligned because the figures are
          tabular.** "24-hour times are all five characters" was the original
          justification and it is true of the count and false of the width:
          Outfit's digits are proportional, so "09:40", with no narrow 1 in
          it, was the widest of three measured on the device and pushed its
          title right. `tabular-nums` gives every digit one width, so every
          24-hour time is one width as well as one length. The cost is a
          character of rag in 12-hour mode, between "9:15 a.m." and
          "12:05 p.m.", which is cheaper than a clipped time. */}
      <View className="shrink-0 items-start gap-1">
        <Text
          className={running ? "text-accent" : "text-text-tertiary"}
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {time}
        </Text>
        {Icon ? (
          // **The two rare kinds wear the colour the calendar marks them in.**
          // Nothing tied a red dot on the 9th to the row that put it there:
          // the calendar spoke in dots and rings, the log in glyphs and words,
          // and the only shared mark was the goal bar. The mark cannot carry a
          // 6px glyph, so colour is the channel that fits — amber is
          // medication and red is an incident on both surfaces, and the
          // legend's words are the row's own label.
          //
          // A walk and a meal stay in the column's tone. They are as common
          // here as they are on the calendar, where they get no hue either,
          // and four coloured rows would leave the two that matter competing.
          // The icon is decorative in the accessibility tree — the row names
          // its kind in text — so no meaning rests on the colour alone.
          <Icon
            size={18}
            strokeWidth={2}
            color={
              running ? colors.accent : (spec?.tone ?? colors.textTertiary)
            }
          />
        ) : null}
      </View>
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          {pending ? (
            // Decorative: the row's name says the word, so a reader who
            // cannot see this has already been told.
            // **La marca se va con una transición, no de golpe.** Aparecer
            // es una noticia y puede ser instantáneo; irse es el final de
            // algo, y un elemento que desaparece entre dos fotogramas se lee
            // como un fallo de dibujo antes que como «ya está». 200 ms es lo
            // que tarda en leerse como que la fila se asienta.
            //
            // **Solo a la salida.** La marca entra en el mismo fotograma en
            // que la parada falla, junto al toast y al temblor del control:
            // ahí ya hay tres cosas diciendo lo mismo y una cuarta llegando
            // despacio sería ruido.
            //
            // No lleva prueba, y es deliberado: lo único que se podría
            // afirmar es que el elemento tarda 200 ms en irse, que es una
            // aserción contra un reloj — justo la clase de carrera que hoy
            // costó una suite entera. Se verifica en el dispositivo, con una
            // grabación, que es como se miden las animaciones aquí.
            <Animated.View
              exiting={reduceMotion ? undefined : FadeOut.duration(200)}
              testID={`home-entry-pending-${event.id}`}
              className="shrink-0"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              aria-hidden
            >
              <CloudOff size={16} strokeWidth={2} color={colors.warning} />
            </Animated.View>
          ) : null}
          {/* **Not `home-entry-…`**: the suite counts rows by that prefix, and
              a title inside the row carrying it counted every row twice. */}
          <Text
            testID={`log-title-${event.id}`}
            className="shrink font-semibold text-text-primary"
          >
            {title}
          </Text>
        </View>
        {described ? (
          // **A running walk's state takes the accent**, like the time and the
          // glyph beside it: all three say the same thing, and one of them
          // reading in the column's ordinary tone made it look like the row's
          // content rather than its status.
          <Text className={running ? "text-accent" : "text-text-secondary"}>
            {described}
          </Text>
        ) : null}
        {event.note ? (
          // **The note renders its Markdown.** A tutor writing "**Cojea** de
          // la pata derecha" after a vet visit gets the emphasis they meant;
          // one who writes a plain sentence gets a plain sentence back, which
          // is the whole bargain of writing Markdown by hand.
          <Markdown
            text={event.note}
            className="text-xs text-text-tertiary"
            compact
          />
        ) : null}
      </View>

      {/* **Right of the row, where the eye ends up rather than starts.** The
          walk's own facts read first; this is what it left behind. One mark
          per stool — the count is what a glance wants during a food
          transition, and the shape is what makes two days comparable without
          reading anything. The row's accessible name already says all of it
          in words, so these are decoration to a reader. */}
      {stools.length > 0 ? (
        <View className="shrink-0 flex-row items-start gap-1 pt-0.5">
          {stools.map((stool, index) => (
            <View
              key={`${index}-${stool}`}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              aria-hidden
            >
              <StoolMark value={stool} size={20} color={colors.textTertiary} />
            </View>
          ))}
        </View>
      ) : null}
      {/* Where the meal's check is, so what is done lines up in a column. */}
      {given ? (
        <View
          testID={`log-given-${event.id}`}
          className="shrink-0 pt-0.5"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          <CircleCheck size={24} strokeWidth={2} color={colors.accent} />
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * The sheet that adds one entry, or corrects one.
 *
 * Local to this screen rather than in `components/ui`: it is not a primitive,
 * it is this screen's form. It becomes shared the day a second surface needs
 * it — the health tab will need its own, for weights and treatments, and
 * whether that is this sheet with two more kinds or a different one is a
 * decision for when it exists rather than now.
 *
 * **Adding and correcting are the same form.** An edit reopens the sheet the
 * entry was created from, prefilled, and the heading says "Editar paseo" —
 * the button still says what pressing it does, because "Editar" on a control
 * that saves describes the sheet rather than the press.
 *
 * **The time that is prefilled is the one the tutor is standing in: HASTA.**
 * The entry happens after getting home, so "now" is when the walk *ended*, not
 * when it began — the first version had it the other way round and was quietly
 * asking the tutor to correct the one field it had filled in. So HASTA opens on
 * the current time and DESDE opens empty.
 *
 * **DESDE and HASTA are the facts; DURACIÓN is a reading of them.** Editing
 * either time recomputes the duration, and the duration is never typed: it
 * used to write back into a time — typed, or by a -15 / +15 pair of buttons —
 * and that coupling is where a running walk's real start was overwritten
 * twice, so the field only shows. It is still saved, and a row that has a
 * length and no second time (a walk across midnight, a stored one with only a
 * HASTA) carries it through `save` untouched.
 *
 * Nothing else is proposed. A prefilled thirty minutes would be a fabricated
 * walk one careless tap away, and **a walk with only an end time is a valid
 * entry**: it still happened, and `occurred_at` takes the end, which is the
 * only time anybody wrote down.
 *
 * **Delete lives here, not in the list**, and asks once in place. A row in a
 * scrolling list is a mis-tap waiting to happen; a modal on top of a modal is
 * worse on Android than the question it would ask.
 */
function EntrySheet({
  kind,
  event,
  day,
  dayLabel,
  petId,
  onClose,
  onSaved,
  onFailed,
  onEndCourse = null,
  timeMeans = "end",
  running = false,
}: {
  kind: EventKind;
  /** The entry being corrected, or null when this is a new one. */
  event: PetEventRow | null;
  day: Date;
  /**
   * Which day this writes to, when it is not today.
   *
   * Said out loud rather than assumed: the same sheet, opened from a day three
   * back, saves three days back — and a form that looks identical whichever
   * day it lands on is a form that will land on the wrong one. No validation
   * changed for this: every time check compares an instant against the real
   * now, so any hour of a past day is already in the past and today's future
   * is still refused.
   */
  dayLabel: string | null;
  petId: string;
  onClose: () => void;
  /**
   * Reports the walk's minutes, so the day can tell whether it just won —
   * and whether the row went away, so it can tell what the day now adds up
   * to.
   *
   * **`removed` is not the same question as `walkMinutes === null`**, which
   * is also what a saved meal and a walk with no length report. A deletion
   * takes the entry's own minutes off the day and a save puts new ones in
   * their place; the goal bar's journey is drawn between those two totals,
   * so the one thing it cannot work out from the minutes alone is whether
   * there is still a row.
   */
  onSaved: (walkMinutes: number | null, removed: boolean) => void;
  onFailed: (message: string) => void;
  /** Ends the course at this dose; null where that is not offered. */
  onEndCourse?: (() => Promise<boolean>) | null;
  /**
   * What a walk's lone `occurred_at` means when there is no duration.
   *
   * **Default `"end"`, which is what every stored row meant before the
   * timer.** "I got back at 20:15 and did not write a length" is the fastest
   * valid entry there is, and the sheet has always read it that way. A walk in
   * progress has exactly the same shape and the opposite meaning, so the day
   * view — which is the only thing that knows — says so.
   */
  timeMeans?: "start" | "end";
  /**
   * This is the walk the device has running, so its times are not editable.
   *
   * **A separate flag from `timeMeans`, though the day view derives both from
   * the same test.** `timeMeans` says how to *read* a lone time and is about
   * the row's shape; this says what may be *changed*, and the two could part
   * ways — a walk read as "start" is not necessarily one to lock. While it
   * holds, DESDE, HASTA and their clock faces are disabled, because the start
   * is a measurement the timer took and not something to be corrected under a
   * walk still in progress. The note and the stools are the reason the row is
   * opened mid-walk, and stay as they are. The cost, accepted: pressing start
   * five minutes late cannot be fixed until the walk is stopped.
   */
  running?: boolean;
}) {
  const spec = KINDS[kind];
  const isWalk = kind === "walk";
  const { settings } = useSettings();
  const durationFormat = settings.durationFormat;

  const occurred = event ? new Date(event.occurred_at) : null;
  const storedMinutes = event?.duration_minutes ?? null;

  /**
   * The two time fields as the sheet opens, read back from the row.
   *
   * **This used to be called the anchor, and `at` used to always be it.** For
   * every kind but the walk it still is — one time, and nothing to derive it
   * from. A stored walk keeps its start in `occurred_at`, so reopening one
   * adds the duration back on to recover the HASTA it was entered from; when
   * that end lands on the next day there is no HASTA this form can hold and
   * DESDE carries the walk on its own. A walk in progress is that same shape
   * with no duration yet, which is what `timeMeans` is for.
   *
   * One source for the three places that need it: `at`, `from`, and `opened`.
   */
  const [initial] = useState(() => {
    const now = new Date();
    if (!occurred) return { at: formatTimeOfDay(now), from: "" };
    if (storedMinutes) {
      const end = endWithinDay(occurred, storedMinutes);
      // A walk that crossed midnight has no HASTA this form can hold, so the
      // duration carries it — `startWithinDay`'s rule, in the other direction.
      return {
        at: end ? formatTimeOfDay(end) : "",
        from: formatTimeOfDay(occurred),
      };
    }
    return timeMeans === "start"
      ? { at: "", from: formatTimeOfDay(occurred) }
      : { at: formatTimeOfDay(occurred), from: "" };
  });

  const [at, setAt] = useState(initial.at);
  /** A walk's start. Empty means nobody wrote it down. */
  const [from, setFrom] = useState(initial.from);
  /** What the duration field shows while it is being typed into. */
  const [durationText, setDurationText] = useState(() =>
    storedMinutes ? formatDuration(storedMinutes, durationFormat) : "",
  );
  const [value, setValue] = useState(
    () => (event && eventDetail(event, "what")) || "",
  );
  const [note, setNote] = useState(() => event?.note ?? "");
  const [atError, setAtError] = useState<string | null>(null);
  const [fromError, setFromError] = useState<string | null>(null);
  const [stools, setStools] = useState<Stools>(() =>
    readStools(event?.details),
  );
  const [stoolsOpen, setStoolsOpen] = useState(false);

  /**
   * What the entry looked like when the sheet opened, for the dirty check.
   *
   * A `useState` initialiser rather than a ref, because this is read during
   * render and a ref read there is the defect `react-hooks/refs` exists to
   * catch. It never changes: the sheet is remounted for each entry.
   */
  const [opened] = useState(() => ({
    at: initial.at,
    from: initial.from,
    // The duration is compared too, although it only ever follows the two
    // times: it is part of what `save` writes, and a crossed walk's HASTA is
    // empty, so there the duration is the one fact the times do not carry.
    duration: storedMinutes
      ? formatDuration(storedMinutes, durationFormat)
      : "",
    value: (event && eventDetail(event, "what")) || "",
    note: event?.note ?? "",
    stools: readStools(event?.details).join(","),
  }));
  const [durationError, setDurationError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  /** One question at a time: opening this one closes the delete's. */
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  /**
   * **Only an edit can be unchanged.** The profile's blocks disable their save
   * until something differs from the row, and correcting an entry is the same
   * situation: reopening a walk and pressing Guardar with nothing touched is a
   * write with nothing in it.
   *
   * A *new* entry is not. It has no stored version to differ from, and an
   * untouched walk is a complete record on purpose — nothing but the time you
   * got back is a documented, valid entry, and the fastest one there is. So
   * the rule applies where it means something and nowhere else.
   */
  const dirty =
    !event ||
    at !== opened.at ||
    from !== opened.from ||
    durationText !== opened.duration ||
    value !== opened.value ||
    note !== opened.note ||
    stools.join(",") !== opened.stools;

  /** Recomputes the duration shown from the two times. Never writes into one. */
  const showDuration = useCallback(
    (fromText: string, atText: string) => {
      // **A time that does not parse is not a reason to throw the duration
      // away**: not a time *yet* is mid-typing, not an error. It is also the
      // only rule that survives a real keyboard. Deleting "10:48" on Android
      // fires one change per key, so the field passes through "10:" and "1" on
      // its way to empty, and clearing on each of those wiped a duration the
      // final empty string was then careful to preserve. The web hid it
      // completely: `fill("")` is a single event.
      //
      // **An *empty* DESDE next to a HASTA is the one exception, and it is
      // not mid-typing.** The duration is only ever a reading of the two
      // times now, so with one of them gone and HASTA standing alone there is
      // nothing left to read it from. The case this closes is narrow and
      // real: clear DESDE, then type a *new* HASTA, and the length left
      // behind is one that was measured from a start no longer on the form —
      // stale against the time it now sits next to, and unclearable, because
      // the field cannot be typed into. The other way round — DESDE and no
      // HASTA — keeps the duration, because that is the walk across midnight,
      // where the length is the fact.
      //
      // **A HASTA before its DESDE is mid-typing too**, and the same rule
      // covers it: `minutesBetween` says null for a pair in that order, and
      // clearing on it would throw away a crossed walk's stored length the
      // moment the tutor typed the real 00:10 end next to its 23:40 start.
      // `save` refuses the pair on DESDE's own field, where it can be seen
      // and corrected; the last good reading stays in place until two times
      // that make sense replace it.
      const start = fromText.trim() ? parseTimeOfDay(fromText, day) : null;
      const end = parseTimeOfDay(atText, day);
      if (end && !fromText.trim()) {
        setDurationText("");
        return;
      }
      if (!start || !end) return;
      const total = minutesBetween(start, end);
      if (total === null) return;
      setDurationText(formatDuration(total, durationFormat));
    },
    [day, durationFormat],
  );

  const editAt = useCallback(
    (text: string) => {
      setAt(text);
      showDuration(from, text);
    },
    [showDuration, from],
  );

  const editFrom = useCallback(
    (text: string) => {
      setFrom(text);
      showDuration(text, at);
    },
    [showDuration, at],
  );

  /**
   * Tidies a time once focus leaves: "900" becomes "09:00".
   *
   * **On blur, and only on blur.** The number pad has no colon, so the field
   * has to take `900` — and inserting the colon as the digits arrive does not
   * work: a focused `TextInput` on Android ignores a value JS rewrites, so
   * `9000` stayed `9000` on the device while the browser showed `90:00`. This
   * is the correction the platform does honour.
   */
  const tidyTime = useCallback(
    (text: string, set: (value: string) => void) => {
      const parsed = parseTimeOfDay(text, day);
      if (parsed) set(formatTimeOfDay(parsed));
    },
    [day],
  );

  const save = useCallback(async () => {
    const end = parseTimeOfDay(at, day);
    const start = isWalk && from.trim() ? parseTimeOfDay(from, day) : null;

    // **HASTA is required unless DESDE can stand in for it.** A walk needs two
    // times, or one time and a length; everything else still needs the hour it
    // happened at. Emptiness is the test, not parseability: only an *empty*
    // HASTA can be stood in for, so a typed one that does not parse is refused
    // rather than dropped in silence.
    if (!end && (at.trim() || !(isWalk && from.trim()))) {
      setAtError("Escríbela como 09:15");
      return false;
    }
    if (end && end.getTime() > Date.now() + 60_000) {
      setAtError(isWalk ? "¿Todavía no ha vuelto?" : "¿Todavía no ha pasado?");
      return false;
    }
    setAtError(null);

    if (isWalk && from.trim() && !start) {
      setFromError("Escríbela como 09:15");
      return false;
    }
    // With no HASTA the start is what `occurred_at` becomes, so it gets the
    // same future check HASTA does, and on its own field: a message about one
    // field does not belong in a toast. With both times present HASTA is
    // later than DESDE and has already been checked above.
    if (start && start.getTime() > Date.now() + 60_000) {
      setFromError("¿Todavía no ha salido?");
      return false;
    }
    setFromError(null);

    let occurredAt = end as Date;
    let walkMinutes: number | null = null;

    if (isWalk && start && end) {
      walkMinutes = minutesBetween(start, end);
      if (walkMinutes === null) {
        // Still refused, and deliberately: a HASTA typed before its DESDE is a
        // mistyped digit far more often than a walk across midnight. What the
        // app now records is a crossing it *measured*, where it holds both
        // instants and guesses nothing.
        setFromError("Tiene que ser antes de la hora de vuelta");
        return false;
      }
      occurredAt = start;
    } else if (isWalk) {
      const typed = parseDuration(durationText);
      // A duration out of range is refused here rather than dropped. The
      // field is no longer typed into, so what arrives is the stored length
      // or a reading of two times — valid by construction — and these checks
      // are the guard that keeps `save` from depending on that: filing a walk
      // under a length nobody could have meant is worse than refusing it.
      if (durationText.trim() && (typed === null || typed <= 0)) {
        setDurationError("Escríbela como 45 min o 1h 30m");
        return false;
      }
      if (typed !== null && typed > MAX_WALK_MINUTES) {
        setDurationError("Como mucho 24 horas");
        return false;
      }
      walkMinutes = typed;
      // A walk known only by its start: `occurred_at` is that start, and the
      // length is the fact. This is the walk in progress, and the walk that
      // crossed midnight, which are the same row.
      if (start) occurredAt = start;
    }

    const payload = {
      kind,
      occurredAt,
      durationMinutes: walkMinutes,
      note: note || null,
      details: {
        ...(spec.field && value.trim() ? { what: value.trim() } : {}),
        // Absent rather than empty on a walk with none — see `writeStools`.
        ...(isWalk ? writeStools(stools) : {}),
        // **Only HASTA and no length is a walk that is over**, and it has the
        // shape of one in progress: the mark is the only thing that tells
        // them apart (`walkEnded`). DESDE and no length is the live walk, or
        // one across midnight, and gets none.
        ...(isWalk && walkMinutes === null && !start ? { ended: true } : {}),
      },
    };

    const { error } = event
      ? await updateEvent(event.id, payload)
      : await logEvent(petId, payload);

    if (error) {
      onFailed(error);
      return false;
    }

    onSaved(walkMinutes, false);
    return true;
  }, [
    at,
    from,
    durationText,
    stools,
    day,
    isWalk,
    spec,
    value,
    note,
    petId,
    kind,
    event,
    onFailed,
    onSaved,
  ]);

  const remove = useCallback(async () => {
    if (!event) return false;
    const { error } = await deleteEvent(event.id);
    if (error) {
      onFailed(error);
      return false;
    }
    // A deletion never celebrates, whatever it does to the total.
    onSaved(null, true);
    return true;
  }, [event, onFailed, onSaved]);

  return (
    <Sheet onClose={onClose} scrimTestID="entry-scrim">
      <>
        <Text
          testID="entry-title"
          accessibilityRole="header"
          className="mb-5 font-bold text-xl text-text-primary"
        >
          {event ? spec.editAction : spec.action}
        </Text>
        {dayLabel ? (
          <Text testID="entry-day" className="-mt-3 mb-5 text-text-tertiary">
            {dayLabel}
          </Text>
        ) : null}

        {isWalk ? (
          <>
            <View className="flex-row gap-3">
              <View className="flex-1">
                <TextField
                  testID="entry-from"
                  trailing={
                    <TimePicker
                      testID="entry-from-picker"
                      label="Desde"
                      value={from}
                      // **The dial is the other way into the same field**, so
                      // it goes through the same handler the keyboard does.
                      // Writing the time straight in left the duration
                      // reading whatever the previous pair came to: a stored
                      // 10:00–10:45 walk whose HASTA was moved to 11:00 on
                      // the clock face still said 45 min while `save` stored
                      // 60 — and the field is read-only, so that was a wrong
                      // number the tutor could see and not correct.
                      onChange={editFrom}
                      disabled={running}
                    />
                  }
                  label="Desde"
                  value={from}
                  onChangeText={editFrom}
                  onBlur={() => tidyTime(from, setFrom)}
                  placeholder="09:15 o 915"
                  error={fromError}
                  keyboardType="number-pad"
                  maxLength={5}
                  disabled={running}
                />
              </View>
              <View className="flex-1">
                <TextField
                  testID="entry-to"
                  trailing={
                    <TimePicker
                      testID="entry-to-picker"
                      label="Hasta"
                      value={at}
                      // Through `editAt` for the reason DESDE's dial is — see
                      // above.
                      onChange={editAt}
                      disabled={running}
                    />
                  }
                  label="Hasta"
                  value={at}
                  onChangeText={editAt}
                  onBlur={() => tidyTime(at, setAt)}
                  placeholder="09:45 o 945"
                  error={atError}
                  keyboardType="number-pad"
                  maxLength={5}
                  disabled={running}
                />
              </View>
            </View>

            {/* **A reading, not a field.** The two times above are what the
                tutor types and this is what they come to, so it is not
                editable and says nothing to type. On a finished walk it
                stays in the primary tone on purpose: a value drawn like a
                disabled control invites the tutor to fight it.

                **On a walk in progress it joins the lock.** DESDE and HASTA
                go tertiary there, and the one field that is *always* locked
                reading as the most editable of the three said the opposite
                of what is true. Locked is a property of the moment, so the
                three take it together. It takes only the width its value
                needs. */}
            <View className="mb-5" style={{ width: 140 }}>
              <TextField
                testID="entry-duration"
                label="Duración"
                value={durationText}
                editable={false}
                disabled={running}
                placeholder="—"
                error={durationError}
                className=""
              />
            </View>
          </>
        ) : (
          <TextField
            testID="entry-time"
            trailing={
              <TimePicker
                testID="entry-time-picker"
                label="Hora"
                value={at}
                // `editAt`, not `setAt`, although a non-walk has no duration
                // to recompute — `from` is always empty here, so the extra
                // call writes the empty string the field already holds. One
                // handler for both ways into the field is the rule; two is
                // how the walk's dial drifted from its keyboard.
                onChange={editAt}
              />
            }
            label="Hora"
            value={at}
            onChangeText={editAt}
            onBlur={() => tidyTime(at, setAt)}
            placeholder="09:15 o 915"
            error={atError}
            keyboardType="number-pad"
            maxLength={5}
          />
        )}

        {spec.field ? (
          <TextField
            testID="entry-value"
            label={spec.field.label}
            value={value}
            onChangeText={setValue}
            placeholder={spec.field.placeholder}
            maxLength={80}
          />
        ) : null}

        {/* **The kaka button rides in the note's own row**, because typing
            "💩" into the note is the habit it replaces — and it costs the
            walk no vertical space at all until somebody asks for it. Only the
            walk has one: the other three kinds are a moment, not an outing. */}
        <View className="flex-row items-end gap-3">
          <View className="min-w-0 flex-1">
            <TextField
              testID="entry-note"
              multiline
              label="Nota"
              value={note}
              onChangeText={setNote}
              placeholder="¿Algo que contar?"
              limit={NOTE_LIMIT}
              corner={<MarkdownHelp testID="entry-note-help" />}
            />
          </View>
          {isWalk ? (
            <View className="mb-5">
              <StoolToggle
                open={stoolsOpen}
                onToggle={() => setStoolsOpen((was) => !was)}
              />
            </View>
          ) : null}
        </View>

        {isWalk ? (
          <StoolField open={stoolsOpen} value={stools} onChange={setStools} />
        ) : null}

        <View className="mt-2 flex-row gap-3">
          <Pressable
            testID="entry-cancel"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Cancelar"
            style={{ minHeight: TOUCH_TARGET }}
            className="flex-1 items-center justify-center rounded-xl border border-border-strong py-4 active:opacity-70"
          >
            <Text className="text-text-secondary">Cancelar</Text>
          </Pressable>
          <View className="flex-1">
            <Button
              testID="entry-save"
              variant="primary"
              label={event ? "Guardar cambios" : "Guardar"}
              successLabel="Apuntado"
              errorLabel="No se ha podido guardar"
              // Nothing to save says so rather than inviting a pointless
              // write — the profile's rule, and it only reaches an edit.
              disabled={!dirty}
              onPress={save}
            />
          </View>
        </View>

        {event ? (
          <View className="mt-6 border-t border-border-default pt-4">
            {/* Ending writes the course and not this entry, so it is not
                offered over changes still unsaved. */}
            {onEndCourse && !dirty ? (
              confirmingEnd ? (
                <EndingNotice
                  kind="last-dose"
                  words="Esta será la última toma. El diario deja de pedir las siguientes."
                  onCancel={() => setConfirmingEnd(false)}
                  onConfirm={onEndCourse}
                />
              ) : (
                <Button
                  testID="dose-end"
                  variant="link"
                  icon={CircleStop}
                  label="Terminar con esta toma"
                  onPress={() => {
                    setConfirmingDelete(false);
                    setConfirmingEnd(true);
                  }}
                />
              )
            ) : null}
            {confirmingDelete ? (
              <View className="flex-row items-center justify-between">
                <Text className="text-text-secondary">¿Lo borro?</Text>
                {/* **El hueco se queda donde estaba, y eso es el arreglo.**
                    Se subió a 24 dp midiendo la separación *antes* de que
                    `Button` tuviera suelo de ancho, sin caer en que ese
                    suelo ya iba a separar las dos opciones por su cuenta.
                    Con las dos cosas, la distancia visual entre «No» y
                    «Sí, bórralo» pasó de 17,5 dp a 55 y la pareja dejó de
                    leerse como dos respuestas a la pregunta de al lado
                    — dicho por el tutor al verlo, medido después. */}
                <View className="flex-row items-center gap-5">
                  <Button
                    testID="entry-delete-cancel"
                    variant="link"
                    label="No"
                    accessibilityLabel="No borrarlo"
                    onPress={() => setConfirmingDelete(false)}
                  />
                  <Button
                    testID="entry-delete-confirm"
                    variant="link"
                    tone="danger"
                    label="Sí, bórralo"
                    successLabel="Borrado"
                    errorLabel="No se ha podido borrar"
                    onPress={remove}
                  />
                </View>
              </View>
            ) : (
              <Button
                testID="entry-delete"
                variant="link"
                tone="danger"
                label="Borrar este registro"
                onPress={() => {
                  setConfirmingEnd(false);
                  setConfirmingDelete(true);
                }}
              />
            )}
          </View>
        ) : null}
      </>
    </Sheet>
  );
}

/**
 * One day back or forward.
 *
 * Icon-only, so the name is spoken rather than shown — and disabled rather
 * than hidden on today: a control that disappears takes its own explanation
 * with it, and "there is no tomorrow yet" is worth leaving visible.
 */
function DayStep({
  testID,
  icon: Icon,
  label,
  disabled = false,
  onPress,
}: {
  testID: string;
  icon: LucideIcon;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      aria-disabled={disabled}
      style={{ minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET }}
      className="items-center justify-center rounded-xl active:opacity-70"
    >
      <Icon
        size={24}
        strokeWidth={2.5}
        color={disabled ? colors.textMuted : colors.textSecondary}
      />
    </Pressable>
  );
}
