import { afterEach, describe, expect, it, vi } from "vitest";
import { bucketWaitMs, meterSearch, METER } from "../../supabase/functions/_shared/clinician-engine/search-meter";

// In-memory query adapter exercises the actual meter without customer records.
type Event = { user_id: string; kind: string; query_norm?: string; created_at: string };
function database(events: Event[] = []) {
  return {
    events,
    from(table: string) {
      if (table !== "search_meter_events") throw new Error(`Unexpected table: ${table}`);
      let predicates: Array<(row: Event) => boolean> = [];
      let head = false;
      let cap = Infinity;
      const query = {
        select(_columns: string, options?: { head?: boolean }) { head = options?.head ?? false; return query; },
        eq(key: keyof Event, value: unknown) { predicates.push(row => row[key] === value); return query; },
        gte(key: keyof Event, value: string) { predicates.push(row => String(row[key]) >= value); return query; },
        order() { return query; },
        limit(value: number) { cap = value; return query; },
        async insert(row: Omit<Event, "created_at">) {
          events.push({ ...row, created_at: new Date().toISOString() });
          return { error: null };
        },
        then(resolve: (value: { data: Event[] | null; count: number }) => unknown) {
          const rows = events.filter(row => predicates.every(predicate => predicate(row))).slice(0, cap);
          return Promise.resolve({ data: head ? null : rows, count: rows.length }).then(resolve);
        },
      };
      return query;
    },
  };
}
const now = Date.parse("2026-12-09T02:32:00Z");
const request = { userId: "ordinary-user", query: "Find CRNAs in Johnstown, Pennsylvania.", page: 0, userAgent: null };
function history(count: number, spacing: number): Event[] {
  return Array.from({ length: count }, (_, index) => ({
    user_id: request.userId, kind: "search", query_norm: `other query ${index}`,
    created_at: new Date(now - (count - index) * spacing).toISOString(),
  }));
}
afterEach(() => vi.useRealTimers());

describe("search protection uses behavior, never browser identity", () => {
  it.each([null, "", "Mozilla/5.0 Chrome/131", "Mozilla/5.0 Safari/605", "Oslr Desktop", "Deno/2", "curl/8", "python-requests/2"])(
    "allows an ordinary authenticated search with header %s", async userAgent => {
      vi.useFakeTimers().setSystemTime(now);
      const db = database();
      const result = await meterSearch(db, { ...request, userAgent });
      expect(result.ok).toBe(true);
      expect(db.events).toHaveLength(1);
      expect(db.events[0].kind).toBe("search");
    },
  );
  it("blocks a ninth new search in a stream spaced 0.2 seconds apart", async () => {
    vi.useFakeTimers().setSystemTime(now);
    const result = await meterSearch(database(history(8, 200)), request);
    expect(result.ok).toBe(false);
    if (result.ok !== false) throw new Error("Rapid stream should be throttled");
    expect(result.code).toBe("burst");
    expect(result.status).toBe(429);
    expect(result.retry_after_ms).toBeGreaterThan(0);
  });
  it("does not flag twenty spaced searches with no profile opens or saves as a bot", async () => {
    vi.useFakeTimers().setSystemTime(now);
    expect((await meterSearch(database(history(20, 60_000)), request)).ok).toBe(true);
  });
  it("allows repeat searches and pagination without counting again", async () => {
    vi.useFakeTimers().setSystemTime(now);
    const db = database([{ ...history(1, 1000)[0], query_norm: "find crnas in johnstown pennsylvania" }]);
    expect(await meterSearch(db, request)).toMatchObject({ ok: true, counted: false });
    expect(await meterSearch(db, { ...request, page: 1 })).toMatchObject({ ok: true, counted: false });
    expect(db.events.filter(event => event.kind === "search")).toHaveLength(1);
  });
  it("preserves the daily usage allowance", async () => {
    vi.useFakeTimers().setSystemTime(now);
    const result = await meterSearch(database(history(METER.daily, 30_000)), request);
    expect(result).toMatchObject({ ok: false, code: "daily_limit", status: 429 });
  });
  it("preserves the hourly usage allowance", async () => {
    vi.useFakeTimers().setSystemTime(now);
    const result = await meterSearch(database(history(METER.hourly, 30_000)), request);
    expect(result).toMatchObject({ ok: false, code: "hourly_limit", status: 429 });
  });
  it("recovers the burst budget after a normal pause", () => {
    expect(bucketWaitMs(Array.from({ length: 8 }, (_, index) => now - 30_000 + index * 200), now)).toBe(0);
  });
});