import { describeFailure, withTimeout } from "./failures";

/**
 * How many rows one request asks for. It matches the Data API's cap on this
 * project (1,000 rows a response), which truncates silently: a read that
 * asked for everything got the first thousand and no error.
 */
export const PAGE_SIZE = 1000;

/**
 * Reads every row of a query by asking for it a page at a time.
 *
 * **The caller builds each page's query**, because a Supabase builder is one
 * request and cannot be rewound; this module therefore knows nothing of
 * `supabase`. The order the caller gives must be total (a tie-breaking `id`),
 * or a row on a page boundary can appear twice or not at all.
 *
 * **The offset advances by the rows received, not by `PAGE_SIZE`**, so a
 * server that caps lower than asked is read to the end instead of skipping
 * what it did not send. Reading stops at the first empty page, and an id seen
 * twice keeps its first appearance (a write between two pages shifts rows).
 *
 * **All or nothing**: any failure returns no rows and the message, never half
 * a list that would read as the whole.
 */
export async function readAllPages<T extends { id: string }>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
  what: string,
): Promise<{ rows: T[]; error: string | null }> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let offset = 0;
  try {
    for (;;) {
      const { data, error } = await withTimeout(
        page(offset, offset + PAGE_SIZE - 1),
        what,
      );
      if (error) return { rows: [], error: describeFailure(error, what) };
      if (!data || data.length === 0) return { rows, error: null };
      for (const row of data) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        rows.push(row);
      }
      offset += data.length;
    }
  } catch (cause) {
    return { rows: [], error: describeFailure(cause, what) };
  }
}
