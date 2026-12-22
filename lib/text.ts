/**
 * Text without its accents or its case, for matching what somebody typed.
 *
 * **Spanish makes this necessary rather than nice.** A tutor hunting for the
 * deworming types "desparasitacion" on a phone keyboard that did not offer the
 * accent, and an exact match would tell them the word does not appear in a
 * list where it appears eleven times.
 *
 * **Folded one character at a time, so that both callers share the memo** of
 * `foldChar`: `findMatches` needs it per character anyway.
 */
export function fold(text: string): string {
  let folded = "";
  for (const char of text) folded += foldChar(char);
  return folded;
}

const foldedChars = new Map<string, string>();

/**
 * **Remembered, because on the phone each fold is a trip to Java.** Hermes on
 * Android sends `normalize` and `toLocaleLowerCase` across on every call, and
 * one letter typed matches nearly every note, which `findMatches` then folds
 * character by character: over some 600 entries the screen froze for 5 to
 * 6.5 seconds before the list painted. The map fills once per distinct
 * character, a few hundred at most in what people write, so it needs no limit
 * and nothing can make an entry stale.
 */
function foldChar(char: string): string {
  let folded = foldedChars.get(char);
  if (folded === undefined) {
    folded = char
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase("es");
    foldedChars.set(char, folded);
  }
  return folded;
}

/** Half-open range over the ORIGINAL text: `end` is exclusive. */
export type Range = { start: number; end: number };

/** What was typed, split on spaces, folded, without empties. */
export function searchTerms(text: string): string[] {
  return fold(text)
    .split(/\s+/)
    .filter((term) => term !== "");
}

/**
 * Every place a term appears, as ranges over the original text, sorted and
 * merged where they overlap or touch.
 *
 * **Folding happens character by character** so each folded character keeps
 * the index it came from: a highlight is drawn on what the tutor wrote, accents
 * included, and folding can change the length (a decomposed «o\u0301» folds to
 * one character, a lone combining mark to none).
 */
export function findMatches(text: string, terms: string[]): Range[] {
  const needles = terms.map(fold).filter((term) => term !== "");
  if (needles.length === 0) return [];

  let folded = "";
  const source: number[] = []; // folded index -> original start
  const sourceEnd: number[] = []; // folded index -> original end (exclusive)
  let at = 0;
  for (const char of text) {
    const piece = foldChar(char);
    for (let k = 0; k < piece.length; k++) {
      source.push(at);
      sourceEnd.push(at + char.length);
    }
    folded += piece;
    at += char.length;
  }

  const found: Range[] = [];
  for (const needle of needles) {
    let from = folded.indexOf(needle);
    while (from !== -1) {
      found.push({
        start: source[from],
        end: sourceEnd[from + needle.length - 1],
      });
      from = folded.indexOf(needle, from + 1);
    }
  }

  found.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Range[] = [];
  for (const range of found) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/** The text cut into consecutive pieces, each flagged as a match or not. */
export function splitByMatches(
  text: string,
  matches: Range[],
): { text: string; match: boolean }[] {
  const parts: { text: string; match: boolean }[] = [];
  let cursor = 0;
  for (const { start, end } of matches) {
    if (start > cursor)
      parts.push({ text: text.slice(cursor, start), match: false });
    parts.push({ text: text.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < text.length)
    parts.push({ text: text.slice(cursor), match: false });
  return parts;
}
