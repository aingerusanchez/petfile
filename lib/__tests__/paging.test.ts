import { PAGE_SIZE, readAllPages } from "../paging";

type Row = { id: string };

const rows = (from: number, count: number): Row[] =>
  Array.from({ length: count }, (_, i) => ({ id: `r${from + i}` }));

function fakePage(pages: (Row[] | { error: unknown })[]) {
  const calls: [number, number][] = [];
  const page = jest.fn(async (from: number, to: number) => {
    calls.push([from, to]);
    const next = pages[calls.length - 1] ?? [];
    return "error" in next
      ? { data: null, error: next.error }
      : { data: next, error: null };
  });
  return { page, calls };
}

describe("readAllPages", () => {
  it("reads until an empty page", async () => {
    const { page, calls } = fakePage([
      rows(0, PAGE_SIZE),
      rows(1000, PAGE_SIZE),
      rows(2000, 3),
      [],
    ]);
    const result = await readAllPages(page, "eventsForMonths");
    expect(result.error).toBeNull();
    expect(result.rows).toHaveLength(2003);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
      [2003, 3002],
    ]);
  });

  it("keeps reading when the server caps lower than asked", async () => {
    const { page, calls } = fakePage([rows(0, 500), rows(500, 500), []]);
    const result = await readAllPages(page, "eventsForMonths");
    expect(result.rows).toHaveLength(1000);
    expect(calls[1]).toEqual([500, 1499]);
  });

  it("drops a row repeated across pages", async () => {
    const first = rows(0, 3);
    const { page } = fakePage([first, [first[2], ...rows(3, 2)], []]);
    const result = await readAllPages(page, "eventsForMonths");
    expect(result.rows.map((r) => r.id)).toEqual([
      "r0",
      "r1",
      "r2",
      "r3",
      "r4",
    ]);
  });

  it("returns no rows when any page fails", async () => {
    const { page } = fakePage([
      rows(0, PAGE_SIZE),
      { error: { message: "boom" } },
    ]);
    const result = await readAllPages(page, "eventsForMonths");
    expect(result.rows).toEqual([]);
    expect(result.error).toBeTruthy();
  });
});
