// PostgREST caps each response at the project max-rows (commonly 1000), so
// admin data layers page through with .range() instead of a bare .limit().
// A failing table is logged and returns what was read so far — one missing
// migration never blanks a whole admin page.

const PAGE = 1000;

export async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  label: string,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) {
      console.error(`admin/${label}:`, error.message);
      break;
    }
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < PAGE) break;
  }
  return all;
}

/**
 * Same contract as fetchAll, but reads pages in parallel batches: pages
 * 0..concurrency-1 at once, then the next batch, until a short page. Costs at
 * most `concurrency - 1` empty requests past the end; saves a round trip per
 * page otherwise. The query MUST have a stable, unique order (e.g.
 * created_at, id), or concurrent offset pages can skip or repeat rows.
 */
export async function fetchAllParallel<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  label: string,
  concurrency = 6,
): Promise<T[]> {
  const all: T[] = [];
  for (let batch = 0; ; batch += concurrency) {
    const pages = await Promise.all(
      Array.from({ length: concurrency }, (_, i) => {
        const from = (batch + i) * PAGE;
        return Promise.resolve(build(from, from + PAGE - 1));
      }),
    );
    for (const { data, error } of pages) {
      if (error) {
        console.error(`admin/${label}:`, error.message);
        return all;
      }
      const rows = data ?? [];
      all.push(...rows);
      if (rows.length < PAGE) return all;
    }
  }
}

/** Split a list into chunks (for `.in()` filters that must stay under URL limits). */
export function chunk<T>(xs: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}

/** Run async jobs with at most `limit` in flight; results keep input order. */
export async function mapLimit<T, R>(xs: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length);
  let next = 0;
  const worker = async () => {
    while (next < xs.length) {
      const i = next++;
      out[i] = await fn(xs[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, xs.length) }, worker));
  return out;
}
