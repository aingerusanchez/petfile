import { EVENT_KIND_LABELS, dayKey, eventDetail } from "./events";
import type { EventKind, PetEventRow } from "./events";
import { parseBlocks } from "./markdown";
import { STOOL_SCALE, readStools } from "./stools";
import { describeTreatment, treatmentLabel } from "./treatments";
import type { PetTreatmentRow, TreatmentKind } from "./treatments";
import { findMatches, searchTerms, fold, type Range } from "./text";

export type SearchKind = EventKind | "treatment";
export type SearchQuery = { text: string; kind: SearchKind | null };

export type SearchHit = {
  key: string; // `event:${id}` o `treatment:${id}`
  kind: SearchKind;
  treatmentKind: TreatmentKind | null;
  day: string; // AAAA-MM-DD local
  at: string | null; // occurred_at; null en tratamientos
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

/**
 * A window of `note` around its first match, with the matches re-based onto it.
 * A trimmed side carries «…», which counts as part of the returned text.
 */
export function noteSnippet(
  note: string,
  matches: Range[],
  maxChars: number = SNIPPET_CHARS,
): { text: string; matches: Range[] } {
  if (note.length <= maxChars) return { text: note, matches };

  const first = matches[0] ?? { start: 0, end: 0 };
  const middle = Math.floor((first.start + first.end) / 2);
  let from = Math.max(0, middle - Math.floor(maxChars / 2));
  const to = Math.min(note.length, from + maxChars);
  from = Math.max(0, to - maxChars);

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

function eventHit(event: PetEventRow, terms: string[]): SearchHit | null {
  const kind = event.kind as EventKind;
  const word = EVENT_KIND_LABELS[kind];
  const what = eventDetail(event, "what");
  const note = event.note ? plainNote(event.note) : "";
  const stools = kind === "walk" ? stoolWords(event) : "";

  if (!matchesAll([what, note, word, stools].join("\n"), terms)) return null;

  const title = what ?? word;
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
 * Every entry and treatment that holds all the words typed, newest day first.
 *
 * **«Todos» with nothing typed lists nothing**: the whole diary is not a
 * search result. A kind chip with nothing typed lists everything of that kind.
 */
export function searchDiary(
  events: PetEventRow[],
  treatments: PetTreatmentRow[],
  query: SearchQuery,
): SearchHit[] {
  const terms = searchTerms(query.text);
  if (terms.length === 0 && query.kind === null) return [];

  const wantEvents = query.kind !== "treatment";
  const wantTreatments = query.kind === null || query.kind === "treatment";

  const fromTreatments = wantTreatments
    ? treatments.flatMap((row) => treatmentHit(row, terms) ?? [])
    : [];
  const fromEvents = wantEvents
    ? events
        .filter((event) => query.kind === null || event.kind === query.kind)
        .flatMap((event) => eventHit(event, terms) ?? [])
    : [];

  const byDay = new Map<
    string,
    { treatments: SearchHit[]; events: SearchHit[] }
  >();
  const slot = (day: string) => {
    let entry = byDay.get(day);
    if (!entry) byDay.set(day, (entry = { treatments: [], events: [] }));
    return entry;
  };
  fromTreatments.forEach((hit) => slot(hit.day).treatments.push(hit));
  fromEvents.forEach((hit) => slot(hit.day).events.push(hit));

  return [...byDay.keys()]
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .flatMap((day) => {
      const entry = byDay.get(day)!;
      const events = [...entry.events].sort((a, b) =>
        (a.at ?? "") < (b.at ?? "") ? 1 : -1,
      );
      return [...entry.treatments, ...events];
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
