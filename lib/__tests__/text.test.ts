import { findMatches, fold, searchTerms, splitByMatches } from "../text";
import type * as TextModule from "../text";

describe("fold", () => {
  it("drops accents and case", () => {
    expect(fold("Desparasitación")).toBe("desparasitacion");
  });

  it("folds decomposed text like composed text", () => {
    expect(fold("fútbol".normalize("NFC"))).toBe("futbol");
    expect(fold("fútbol".normalize("NFD"))).toBe("futbol");
  });

  it("folds each distinct character once", () => {
    // A registry of its own, so nothing this file already folded is memoised.
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh = require("../text") as typeof TextModule;
      const text = "Ábaco ".repeat(100);
      const spy = jest.spyOn(String.prototype, "normalize");

      // Through `findMatches`: it is the one that folds character by
      // character, twice per note on every letter typed.
      fresh.findMatches(text, ["abaco"]);
      fresh.findMatches(text, ["abaco"]);
      const calls = spy.mock.calls.length;
      spy.mockRestore();

      expect(calls).toBeLessThanOrEqual(new Set(text).size);
    });
  });
});

describe("searchTerms", () => {
  it("splits on whitespace, folds and drops empties", () => {
    expect(searchTerms("  Gorbea   pavo ")).toEqual(["gorbea", "pavo"]);
    expect(searchTerms("   ")).toEqual([]);
  });
});

describe("findMatches", () => {
  it("indexes the original text, accents included", () => {
    expect(findMatches("Ha vómitado", ["vomit"])).toEqual([
      { start: 3, end: 8 },
    ]);
  });

  it("finds every occurrence of every term", () => {
    expect(findMatches("200 FfJ Pavo + 70", ["ffj", "pavo"])).toEqual([
      { start: 4, end: 7 },
      { start: 8, end: 12 },
    ]);
  });

  it("merges overlapping terms into one range", () => {
    expect(findMatches("Picart", ["pic", "picart"])).toEqual([
      { start: 0, end: 6 },
    ]);
  });

  it("maps decomposed (NFD) text back to its own indices", () => {
    const text = "Ha vo\u0301mitado";
    expect(findMatches(text, ["vomit"])).toEqual([{ start: 3, end: 9 }]);
  });

  it("returns nothing without terms or hits", () => {
    expect(findMatches("hola", [])).toEqual([]);
    expect(findMatches("hola", ["adios"])).toEqual([]);
  });
});

describe("splitByMatches", () => {
  it("covers the whole text without gaps", () => {
    const parts = splitByMatches("Ha vómitado", [{ start: 3, end: 8 }]);
    expect(parts).toEqual([
      { text: "Ha ", match: false },
      { text: "vómit", match: true },
      { text: "ado", match: false },
    ]);
  });

  it("handles no matches and empty text", () => {
    expect(splitByMatches("hola", [])).toEqual([
      { text: "hola", match: false },
    ]);
    expect(splitByMatches("", [])).toEqual([]);
  });
});
