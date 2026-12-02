// Admin data helpers: parallel paging, chunking, bounded concurrency, TTL cache.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chunk, fetchAll, fetchAllParallel, mapLimit } from "../src/lib/fetchAll.ts";
import { cached, clearCached } from "../src/lib/ttlCache.ts";

const table = (n) => Array.from({ length: n }, (_, i) => i);
const pager = (rows, calls = []) => (from, to) => {
  calls.push(from);
  return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
};

test("fetchAllParallel returns every row once, in order (same as fetchAll)", async () => {
  for (const n of [0, 1, 999, 1000, 1001, 5999, 6000, 6001, 13746]) {
    const rows = table(n);
    assert.deepEqual(await fetchAllParallel(pager(rows), "t", 6), rows, `n=${n}`);
    assert.deepEqual(await fetchAll(pager(rows), "t"), rows, `n=${n}`);
  }
});

test("fetchAllParallel stops at the first short page and reads at most one extra batch", async () => {
  const calls = [];
  await fetchAllParallel(pager(table(2500), calls), "t", 4);
  assert.deepEqual(calls, [0, 1000, 2000, 3000]);
});

test("fetchAllParallel keeps what it read when a page fails", async () => {
  const build = (from) => Promise.resolve(from >= 2000 ? { data: null, error: { message: "boom" } } : { data: table(1000), error: null });
  const orig = console.error;
  console.error = () => {};
  try {
    assert.equal((await fetchAllParallel(build, "t", 3)).length, 2000);
  } finally {
    console.error = orig;
  }
});

test("chunk", () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 3), []);
});

test("mapLimit keeps order and caps concurrency", async () => {
  let live = 0, peak = 0;
  const out = await mapLimit(table(20), 3, async (x) => {
    live++;
    peak = Math.max(peak, live);
    await new Promise((r) => setTimeout(r, 2));
    live--;
    return x * 2;
  });
  assert.deepEqual(out, table(20).map((x) => x * 2));
  assert.ok(peak <= 3);
});

test("cached: TTL, in-flight dedupe, failures not cached", async () => {
  clearCached();
  let t = 0, reads = 0;
  const now = () => t;
  const read = async () => ++reads;
  const [a, b] = await Promise.all([cached("k", 100, read, now), cached("k", 100, read, now)]);
  assert.equal(a, 1);
  assert.equal(b, 1);
  t = 50;
  assert.equal(await cached("k", 100, read, now), 1);
  t = 150;
  assert.equal(await cached("k", 100, read, now), 2);

  await assert.rejects(cached("bad", 100, async () => { throw new Error("x"); }, now));
  assert.equal(await cached("bad", 100, async () => "ok", now), "ok");
  clearCached();
});
