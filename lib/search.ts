import { walkTitle } from "./authors";
import { doseLabel, type Medicine } from "./doses";
import { EVENT_KIND_LABELS, dayKey, eventDetail } from "./events";
import type { EventKind, PetEventRow } from "./events";
import { ILLNESS_LABEL } from "./illnesses";
import type { PetIllnessRow } from "./illnesses";
import { parseBlocks } from "./markdown";
import { markState, readRation } from "./meals";
import type { MealMarkRow } from "./meals";
import type { DiaryRead } from "./searchCache";
import { STOOL_SCALE, readStools } from "./stools";
import { describeTreatment, treatmentLabel } from "./treatments";
import type { PetTreatmentRow, TreatmentKind } from "./treatments";
import { findMatches, searchTerms, fold, type Range } from "./text";
import { openWalkIn } from "./walk";

export type SearchKind = EventKind | "treatment" | "illness";
export type SearchQuery = { text: string; kind: SearchKind | null };

export type SearchHit = {
  key: string; // `event:`, `treatment:`, `illness:` o `mark:` y el id
  kind: SearchKind;
  treatmentKind: TreatmentKind | null;
  day: string; // AAAA-MM-DD local
  at: string | null; // occurred_at; null en lo que no tiene hora
  title: string;
  titleMatches: Range[];
  reason: { text: string; matches: Range[] } | null;
  durationMinutes: number | null;
};

const SNIPPET_CHARS = 120;

/**
 * A note as the reader sees it: block markers gone and the two inline ones
 * (`**bold**`, `` `code` ``) with them, blocks joined by a space.
 *
 * **Searching the raw text would find `**` and miss «pollo cocido» split by
 * one**, and highlight ranges would land on characters nobody sees. Only what
 * `Markdown` renders is stripped: an underscore stays, it is not formatting
 * here.
 */
export function plainNote(note: string): string {
  const inline = (text: string) =>
    text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");
  return parseBlocks(note)
    .map((block) =>
      block.kind === "bullets" || block.kind === "numbers"
        ? block.items.map(inline).join(" ")
        : inline(block.text),
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The row shows two lines, some 80 characters: a match has to end within. */
const MATCH_WITHIN = 60;

/** What a trimmed snippet keeps before its match, to read it in context. */
const LEAD_CHARS = 30;

/**
 * Where the snippet of `note` starts: at 0 while the first match already shows
 * from there, otherwise at the first word within `LEAD_CHARS` before it, or
 * closer when the match is long and would end past `MATCH_WITHIN`.
 */
function snippetStart(note: string, match: Range): number {
  if (match.end <= MATCH_WITHIN) return 0;
  // One less than `MATCH_WITHIN`: the «…» in front takes a place.
  const earliest = Math.max(
    match.start - LEAD_CHARS,
    match.end - MATCH_WITHIN + 1,
  );
  const from = Math.max(0, Math.min(match.start, earliest));
  for (let at = from; at <= match.start; at++) {
    if (at === 0 || note[at - 1] === " ") return at;
  }
  // One very long word: cut inside it, but not inside a surrogate pair.
  return /[\uDC00-\uDFFF]/.test(note[from]) ? from + 1 : from;
}

/**
 * A window of `note` that shows its first match, with the matches re-based onto
 * it. A trimmed side carries «…», which counts as part of the returned text.
 *
 * **The window is longer than what the row shows**, two lines of it, so the
 * match goes near the start and not in the middle: centred in 120 characters,
 * two of the five results for «futbol» on the phone hid the highlighted word.
 * A note shorter than the window is trimmed too, for the same reason.
 */
export function noteSnippet(
  note: string,
  matches: Range[],
  maxChars: number = SNIPPET_CHARS,
): { text: string; matches: Range[] } {
  const from = matches[0] ? snippetStart(note, matches[0]) : 0;
  const to = Math.min(note.length, from + maxChars);

  const head = from > 0 ? "…" : "";
  const tail = to < note.length ? "…" : "";
  const shift = head.length - from;
  const rebased = matches
    .filter((m) => m.end > from && m.start < to)
    .map((m) => ({
      start: Math.max(m.start, from) + shift,
      end: Math.min(m.end, to) + shift,
    }));
  return { text: head + note.slice(from, to) + tail, matches: rebased };
}

function noteReason(
  note: string | null,
  terms: string[],
): { text: string; matches: Range[] } | null {
  const plain = note ? plainNote(note) : "";
  if (!plain) return null;
  return noteSnippet(plain, findMatches(plain, terms));
}

function stoolWords(event: PetEventRow): string {
  const labels = readStools(event.details).map(
    (value) => STOOL_SCALE.find((step) => step.value === value)?.label ?? "",
  );
  return labels.filter(Boolean).join(" · ");
}

function matchesAll(haystack: string, terms: string[]): boolean {
  const folded = fold(haystack);
  return terms.every((term) => folded.includes(term));
}

/**
 * An entry of the diary, found by anything written in it.
 *
 * **A walk is titled as the diary titles it** (`walkTitle`), and searched by
 * that title too, so a name finds the walks of whoever took the dog out. No
 * other kind says who logged it.
 */
function eventHit(
  event: PetEventRow,
  terms: string[],
  names: Readonly<Record<string, string>>,
  running: boolean,
): SearchHit | null {
  const kind = event.kind as EventKind;
  const word = EVENT_KIND_LABELS[kind];
  const what = eventDetail(event, "what");
  const note = event.note ? plainNote(event.note) : "";
  const stools = kind === "walk" ? stoolWords(event) : "";

  const title = walkTitle(event, names, running) ?? what ?? word;

  if (!matchesAll([title, what, note, word, stools].join("\n"), terms))
    return null;

  const noteHit = note ? findMatches(note, terms) : [];
  const stoolHit = stools ? findMatches(stools, terms) : [];
  const reason =
    noteHit.length > 0
      ? noteSnippet(note, noteHit)
      : stoolHit.length > 0
        ? { text: stools, matches: stoolHit }
        : noteReason(event.note, terms);

  return {
    key: `event:${event.id}`,
    kind,
    treatmentKind: null,
    day: dayKey(new Date(event.occurred_at)),
    at: event.occurred_at,
    title,
    titleMatches: findMatches(title, terms),
    reason,
    durationMinutes: kind === "walk" ? event.duration_minutes : null,
  };
}

function treatmentHit(row: PetTreatmentRow, terms: string[]): SearchHit | null {
  const kind = row.kind as TreatmentKind;
  const { title } = describeTreatment(row);
  const note = row.note ? plainNote(row.note) : "";

  if (!matchesAll([title, note, treatmentLabel(kind)].join("\n"), terms))
    return null;

  return {
    key: `treatment:${row.id}`,
    kind: "treatment",
    treatmentKind: kind,
    day: row.administered_on,
    at: null,
    title,
    titleMatches: findMatches(title, terms),
    reason: noteReason(row.note, terms),
    durationMinutes: null,
  };
}

/**
 * An illness, on the day it started: that day of the diary is the way in.
 *
 * Found by the names in its course too. When its own words would not have
 * found it, the medicines that did are the reason shown: otherwise the row
 * holds nothing of what was typed.
 */
function illnessHit(
  row: PetIllnessRow,
  course: Medicine[],
  terms: string[],
): SearchHit | null {
  const description = row.description ? plainNote(row.description) : "";
  const own = [row.title, description, ILLNESS_LABEL];
  const names = course.map((medicine) => medicine.name);

  if (!matchesAll([...own, ...names].join("\n"), terms)) return null;

  const matched = course.filter(
    (medicine) => findMatches(medicine.name, terms).length > 0,
  );
  // A course ended and started again is one name twice.
  const line = [...new Set(matched.map(doseLabel))].join(", ");

  return {
    key: `illness:${row.id}`,
    kind: "illness",
    treatmentKind: null,
    day: row.started_on,
    at: null,
    title: row.title,
    titleMatches: findMatches(row.title, terms),
    reason: matchesAll(own.join("\n"), terms)
      ? noteReason(row.description, terms)
      : noteSnippet(line, findMatches(line, terms)),
    durationMinutes: null,
  };
}

/**
 * An answered meal, found by its name, its ration, its note and «Comida».
 *
 * **The title says when it was not eaten**, as the diary's row does (`tomaLine`):
 * a list that answers «cuándo comió X» must not count a full bowl left there.
 * The ration explains the row unless the note is what matched: it is what
 * tells one diet from the next.
 */
function markHit(mark: MealMarkRow, terms: string[]): SearchHit | null {
  const state = markState(mark);
  const title = state ? `${mark.slot_name} (${state})` : mark.slot_name;
  const ration = readRation(mark.ration).food ?? "";
  const note = mark.note ? plainNote(mark.note) : "";

  if (
    !matchesAll([title, ration, note, EVENT_KIND_LABELS.meal].join("\n"), terms)
  )
    return null;

  const noteHit = findMatches(note, terms);
  return {
    key: `mark:${mark.id}`,
    kind: "meal",
    treatmentKind: null,
    day: mark.day,
    at: null,
    title,
    titleMatches: findMatches(title, terms),
    reason:
      ration && noteHit.length === 0
        ? noteSnippet(ration, findMatches(ration, terms))
        : noteReason(mark.note, terms),
    durationMinutes: null,
  };
}

/**
 * Every entry, treatment, illness and answered meal that holds all the words
 * typed, newest day first.
 *
 * **«Todos» with nothing typed lists nothing**: the whole diary is not a
 * search result. A kind chip with nothing typed lists everything of that kind.
 *
 * **Within a day: illnesses, treatments, meals, then the timed entries**,
 * latest first. None of the first three has an hour; a meal's place in the plan
 * orders it.
 */
export function searchDiary(
  {
    events,
    treatments,
    illnesses,
    medicines,
    marks,
    names,
  }: Pick<
    DiaryRead,
    "events" | "treatments" | "illnesses" | "medicines" | "marks" | "names"
  >,
  query: SearchQuery,
): SearchHit[] {
  const terms = searchTerms(query.text);
  if (terms.length === 0 && query.kind === null) return [];

  const wants = (kind: SearchKind) =>
    query.kind === null || query.kind === kind;

  const fromIllnesses = wants("illness")
    ? illnesses.flatMap((row) => {
        const course = medicines.filter((one) => one.illnessId === row.id);
        return illnessHit(row, course, terms) ?? [];
      })
    : [];
  const fromTreatments = wants("treatment")
    ? treatments.flatMap((row) => treatmentHit(row, terms) ?? [])
    : [];
  const fromMarks = wants("meal")
    ? [...marks]
        .sort((a, b) => b.slot - a.slot)
        .flatMap((mark) => markHit(mark, terms) ?? [])
    : [];
  // The diary's own rule for which walk is in progress; at most one is.
  const running = openWalkIn(events, new Date());
  const fromEvents = events
    .filter((event) => wants(event.kind as SearchKind))
    .flatMap((event) => eventHit(event, terms, names, event === running) ?? []);

  const byDay = new Map<
    string,
    { untimed: SearchHit[]; events: SearchHit[] }
  >();
  const slot = (day: string) => {
    let entry = byDay.get(day);
    if (!entry) byDay.set(day, (entry = { untimed: [], events: [] }));
    return entry;
  };
  [...fromIllnesses, ...fromTreatments, ...fromMarks].forEach((hit) =>
    slot(hit.day).untimed.push(hit),
  );
  fromEvents.forEach((hit) => slot(hit.day).events.push(hit));

  return [...byDay.keys()]
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .flatMap((day) => {
      const entry = byDay.get(day)!;
      const events = [...entry.events].sort((a, b) =>
        (a.at ?? "") < (b.at ?? "") ? 1 : -1,
      );
      return [...entry.untimed, ...events];
    });
}

/** Hits (already newest first) grouped under their year. */
export function groupByYear(
  hits: SearchHit[],
): { year: number; count: number; data: SearchHit[] }[] {
  const groups: { year: number; count: number; data: SearchHit[] }[] = [];
  for (const hit of hits) {
    const year = Number(hit.day.slice(0, 4));
    const last = groups[groups.length - 1];
    if (last && last.year === year) {
      last.data.push(hit);
      last.count++;
    } else {
      groups.push({ year, count: 1, data: [hit] });
    }
  }
  return groups;
}
