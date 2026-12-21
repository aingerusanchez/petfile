import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  frequentKey,
  loadFrequent,
  recordSearch,
  saveFrequent,
  suggest,
  type FrequentSearch,
} from "../frequentSearches";

const entry = (text: string, count: number, lastUsed = 0): FrequentSearch => ({
  text,
  count,
  lastUsed,
});

describe("recordSearch", () => {
  it("counts the same search once whatever its accents", () => {
    const first = recordSearch([], "Gorbea", 1);
    const second = recordSearch(first, " gorbéa ", 2);
    expect(second).toEqual([{ text: "gorbéa", count: 2, lastUsed: 2 }]);
  });

  it("ignores a single character", () => {
    expect(recordSearch([], " g ", 1)).toEqual([]);
  });

  it("keeps twenty, dropping the least used", () => {
    let list: FrequentSearch[] = [];
    for (let i = 0; i < 20; i++) list = recordSearch(list, `busca${i}`, i);
    list = recordSearch(list, "busca0", 100); // busca0 now has 2 uses
    list = recordSearch(list, "nueva", 101);
    expect(list).toHaveLength(20);
    expect(list.map((e) => e.text)).toContain("busca0");
    expect(list.map((e) => e.text)).toContain("nueva");
    // the oldest of the single-use entries went
    expect(list.map((e) => e.text)).not.toContain("busca1");
  });
});

it("lets a new search into a full list", () => {
  const full = Array.from({ length: 20 }, (_, i) => entry(`busca${i}`, 3, i));
  const next = recordSearch(full, "nueva", 100);
  expect(next).toHaveLength(20);
  expect(next.map((e) => e.text)).toContain("nueva");
  expect(next.map((e) => e.text)).not.toContain("busca0");
});

describe("suggest", () => {
  const list = [
    entry("vacuna", 2, 5),
    entry("gorbea", 5, 1),
    entry("gota", 2, 9),
  ];

  it("suggests the most used when nothing is typed", () => {
    expect(suggest(list, "")).toEqual(["gorbea", "gota", "vacuna"]);
    expect(suggest(list, "  ", 2)).toEqual(["gorbea", "gota"]);
  });

  it("completes what is being typed", () => {
    expect(suggest(list, "GO")).toEqual(["gorbea", "gota"]);
    expect(suggest(list, "gorbea")).toEqual([]);
  });
});

describe("storage", () => {
  const getItem = AsyncStorage.getItem as jest.Mock;
  const setItem = AsyncStorage.setItem as jest.Mock;

  beforeEach(() => {
    getItem.mockClear();
    setItem.mockClear();
  });

  it("keeps each account's searches apart", async () => {
    expect(frequentKey("a")).not.toBe(frequentKey("b"));
    await saveFrequent("a", [entry("gorbea", 1)]);
    await saveFrequent("b", [entry("vacuna", 1)]);
    const keys = setItem.mock.calls.map((call) => call[0]);
    expect(keys).toEqual([frequentKey("a"), frequentKey("b")]);

    const store = new Map<string, string>(
      setItem.mock.calls.map((call) => [call[0], call[1]]),
    );
    getItem.mockImplementation((key: string) =>
      Promise.resolve(store.get(key) ?? null),
    );
    expect(await loadFrequent("a")).toEqual([entry("gorbea", 1)]);
    expect(await loadFrequent("b")).toEqual([entry("vacuna", 1)]);
    getItem.mockImplementation(() => Promise.resolve(null));
  });

  it("reads malformed storage as empty and drops bad entries", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    getItem.mockResolvedValueOnce("{nope");
    expect(await loadFrequent("a")).toEqual([]);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    getItem.mockResolvedValueOnce(
      JSON.stringify([entry("ok", 1), { text: 3 }, null]),
    );
    expect(await loadFrequent("a")).toEqual([entry("ok", 1)]);
  });
});
