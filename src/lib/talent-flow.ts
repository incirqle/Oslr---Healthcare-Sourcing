/**
 * Talent Flow: every number and chart on the report page, computed from the
 * one saved pull. Pure, so a saved report reads the same forever and
 * changing a filter never asks the server for anything. talent-flow.test.ts
 */

export type PlaceKind = "training" | "employer" | "other";

export interface FlowPerson {
  name: string;
  linkedin_profile_url: string | null;
  profile_picture_url: string | null;
  headline?: string | null;
  current_title: string | null;
  current_company: string | null;
  current_company_start_date: string | null;
  previous_company: string | null;
  previous_title: string | null;
  previous_end_date: string | null;
  current_company_logo?: string | null;
  current_company_domain?: string | null;
  previous_company_logo?: string | null;
  previous_company_domain?: string | null;
  role_group: string;
  specialty: string | null;
  stint_start_date?: string | null;
  place_kind: PlaceKind | null;
  tenure_months: number | null;
}

export interface FlowExclusions {
  internal_move: number;
  side_role: number;
  non_employee: number;
  duplicate: number;
  no_target_entry: number;
  other_role: number;
}

export interface FlowData {
  window_months: number;
  since: string;
  hires: FlowPerson[];
  departures: FlowPerson[];
  hires_returned: number;
  departures_returned: number;
  hire_total_matched: number | null;
  departure_total_matched: number | null;
  excluded: { hires: FlowExclusions; departures: FlowExclusions };
  pulled_at: string;
}

export type Side = "from" | "to";

export const RANGES = [
  { key: "6m", label: "6 months", short: "6M", months: 6 },
  { key: "1y", label: "1 year", short: "1Y", months: 12 },
  { key: "2y", label: "2 years", short: "2Y", months: 24 },
  { key: "5y", label: "5 years", short: "5Y", months: 60 },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];
export const rangeOf = (key: string | null | undefined) => RANGES.find((r) => r.key === key) ?? RANGES[3];

/** "2024-07-01T00:00:00" → [2024, 6]. Parsed by hand so time zones never shift the month. */
function ym(iso: string | null | undefined): [number, number] | null {
  const m = /^(\d{4})-(\d{2})/.exec(String(iso ?? ""));
  return m ? [Number(m[1]), Number(m[2]) - 1] : null;
}
const idx = (p: [number, number]) => p[0] * 12 + p[1];

/** Whole months between a date and the day the report was pulled. The report is a snapshot, so the anchor is the pull date, never today. */
export function monthsAgo(iso: string | null | undefined, anchorISO: string): number | null {
  const a = ym(iso), b = ym(anchorISO);
  return a && b ? idx(b) - idx(a) : null;
}

export const joinedOn = (p: FlowPerson) => p.current_company_start_date;
export const leftOn = (p: FlowPerson) => p.previous_end_date;

export function sliceFlow(data: FlowData, months: number): { hires: FlowPerson[]; departures: FlowPerson[] } {
  const keep = (date: (p: FlowPerson) => string | null) => (p: FlowPerson) => {
    const n = monthsAgo(date(p), data.pulled_at);
    return n !== null && n >= 0 && n < months;
  };
  return { hires: data.hires.filter(keep(joinedOn)), departures: data.departures.filter(keep(leftOn)) };
}

export const placeName = (p: FlowPerson, side: Side) => (side === "from" ? p.previous_company : p.current_company)?.trim() || null;
export const placeKey = (name: string) => name.toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ").trim();

export interface PlaceNode {
  key: string;
  name: string;
  count: number;
  logo: string | null;
  domain: string | null;
  kind: PlaceKind;
  /** Left side only meaningful for destinations: average months people spent here before going there. */
  avgTenure: number | null;
  /** True for the rolled-up "more places" row. */
  rest?: boolean;
}

/** Where people came from (side "from", over joiners) or went (side "to", over leavers), largest first. */
export function places(list: FlowPerson[], side: Side, kinds?: readonly PlaceKind[]): PlaceNode[] {
  const m = new Map<string, PlaceNode & { tenures: number[]; kinds: Record<string, number> }>();
  for (const p of list) {
    const name = placeName(p, side);
    if (!name) continue;
    const k = placeKey(name);
    const n = m.get(k) ?? { key: `${side}:${k}`, name, count: 0, logo: null, domain: null, kind: "employer" as PlaceKind, avgTenure: null, tenures: [], kinds: {} };
    n.count++;
    n.logo ??= (side === "from" ? p.previous_company_logo : p.current_company_logo) ?? null;
    n.domain ??= (side === "from" ? p.previous_company_domain : p.current_company_domain) ?? null;
    const kind = p.place_kind ?? "employer";
    n.kinds[kind] = (n.kinds[kind] ?? 0) + 1;
    if (typeof p.tenure_months === "number") n.tenures.push(p.tenure_months);
    m.set(k, n);
  }
  const out: PlaceNode[] = [];
  for (const n of m.values()) {
    // A place is what most of its people were there for: a hospital that mostly sent fellows is a training pipeline.
    const kind = (Object.entries(n.kinds).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "employer") as PlaceKind;
    if (kinds && !kinds.includes(kind)) continue;
    out.push({ key: n.key, name: n.name, count: n.count, logo: n.logo, domain: n.domain, kind, avgTenure: n.tenures.length ? Math.round(n.tenures.reduce((a, b) => a + b, 0) / n.tenures.length) : null });
  }
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The top places plus one row for everything else, so the chart always adds up. */
export function withRest(nodes: PlaceNode[], limit: number, side: Side): PlaceNode[] {
  if (nodes.length <= limit) return nodes;
  const top = nodes.slice(0, limit - 1);
  const rest = nodes.slice(limit - 1);
  return [...top, { key: `${side}:__rest`, name: `${rest.length} more places`, count: rest.reduce((n, x) => n + x.count, 0), logo: null, domain: null, kind: "employer", avgTenure: null, rest: true }];
}

/** People with no listed place on that side ("previous employer not listed"). */
export const unlisted = (list: FlowPerson[], side: Side) => list.filter((p) => !placeName(p, side)).length;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface Bucket { label: string; joined: number; left: number; net: number }

/** Joined and left over time, oldest first: by month up to a year, by quarter beyond. */
export function timeline(data: FlowData, months: number): Bucket[] {
  const anchor = ym(data.pulled_at);
  if (!anchor) return [];
  const end = idx(anchor);
  const byQuarter = months > 12;
  const slot = (i: number) => (byQuarter ? Math.floor(i / 3) : i);
  const first = slot(end - months + 1), last = slot(end);
  const rows = new Map<number, Bucket>();
  for (let s = first; s <= last; s++) {
    const label = byQuarter ? `Q${(s % 4) + 1} '${String(Math.floor(s / 4)).slice(2)}` : `${MONTHS[s % 12]} '${String(Math.floor(s / 12)).slice(2)}`;
    rows.set(s, { label, joined: 0, left: 0, net: 0 });
  }
  const { hires, departures } = sliceFlow(data, months);
  const add = (list: FlowPerson[], date: (p: FlowPerson) => string | null, key: "joined" | "left") => {
    for (const p of list) {
      const d = ym(date(p));
      const row = d ? rows.get(slot(idx(d))) : undefined;
      if (row) row[key]++;
    }
  };
  add(hires, joinedOn, "joined");
  add(departures, leftOn, "left");
  return [...rows.values()].map((r) => ({ ...r, net: r.joined - r.left }));
}

export const TENURE_BUCKETS = [
  { label: "Under 1 yr", max: 12 },
  { label: "1 to 2 yrs", max: 24 },
  { label: "2 to 3 yrs", max: 36 },
  { label: "3 to 5 yrs", max: 60 },
  { label: "5 to 10 yrs", max: 120 },
  { label: "10+ yrs", max: Infinity },
] as const;

/** How long people stayed before leaving. People with no start date on record are left out and counted. */
export function tenureSpread(departures: FlowPerson[]): { rows: { label: string; count: number }[]; known: number; unknown: number; median: number | null } {
  const known = departures.map((p) => p.tenure_months).filter((n): n is number => typeof n === "number");
  const rows = TENURE_BUCKETS.map((b, i) => ({ label: b.label, count: known.filter((n) => n < b.max && n >= (i ? TENURE_BUCKETS[i - 1].max : 0)).length }));
  return { rows, known: known.length, unknown: departures.length - known.length, median: median(known) };
}

export function median(nums: number[]): number | null {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

/** 30 → "2 yr 6 mo", 8 → "8 mo", 36 → "3 yr". */
export function fmtTenure(months: number | null | undefined): string {
  if (months === null || months === undefined) return "–";
  const y = Math.floor(months / 12), m = months % 12;
  return y === 0 ? `${m} mo` : m === 0 ? `${y} yr` : `${y} yr ${m} mo`;
}

export const KIND_LABEL: Record<PlaceKind, { from: string; to: string }> = {
  employer: { from: "Health systems and practices", to: "Health systems and practices" },
  training: { from: "Training programs", to: "Went into training" },
  other: { from: "Outside clinical work", to: "Outside clinical work" },
};

/** How the people on one side split: employers, training, other, and not listed. */
export function kindMix(list: FlowPerson[], side: Side): { key: PlaceKind | "unlisted"; label: string; count: number }[] {
  const n: Record<string, number> = { employer: 0, training: 0, other: 0, unlisted: 0 };
  for (const p of list) n[placeName(p, side) ? p.place_kind ?? "employer" : "unlisted"]++;
  return [
    { key: "employer" as const, label: KIND_LABEL.employer[side], count: n.employer },
    { key: "training" as const, label: KIND_LABEL.training[side], count: n.training },
    { key: "other" as const, label: KIND_LABEL.other[side], count: n.other },
    { key: "unlisted" as const, label: "Not listed", count: n.unlisted },
  ].filter((x) => x.count > 0);
}

/** Specialties named in the titles, largest first. */
export function specialtyMix(list: FlowPerson[], limit = 8): { label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const p of list) if (p.specialty) m.set(p.specialty, (m.get(p.specialty) ?? 0) + 1);
  return [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, limit);
}

const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington",
  WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia",
};
const FULL_STATES = new Set(Object.values(STATE_NAMES));

/**
 * One row per state. The raw map names the same state twice ("New York,
 * United States": 2,900 and "New York, NY": 2,649, "White Plains, NY": 40);
 * a state's count is its own figure when there is one, else its cities added up.
 */
export function staffByState(byRegion: Record<string, number> | null | undefined): { place: string; count: number }[] {
  if (!byRegion || typeof byRegion !== "object") return [];
  const own = new Map<string, number>(), cities = new Map<string, number>();
  for (const [raw, v] of Object.entries(byRegion)) {
    if (typeof v !== "number" || v <= 0) continue;
    const k = raw.trim();
    const state = /^(.+),\s*United States$/.exec(k)?.[1];
    if (state && FULL_STATES.has(state)) { own.set(state, Math.max(own.get(state) ?? 0, v)); continue; }
    const abbr = /^[^,]+,\s*([A-Z]{2})$/.exec(k)?.[1];
    const full = abbr ? STATE_NAMES[abbr] : null;
    if (full) cities.set(full, (cities.get(full) ?? 0) + v);
  }
  const names = new Set([...own.keys(), ...cities.keys()]);
  return [...names].map((place) => ({ place, count: own.get(place) ?? cities.get(place) ?? 0 })).sort((a, b) => b.count - a.count);
}

export const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

/** The facility page for a name, with its website and record id when known. */
export function facilityHref(input: { name: string; domain?: string | null; id?: number | null }): string {
  const q = new URLSearchParams({ name: input.name });
  if (input.domain) q.set("domain", input.domain);
  if (input.id) q.set("id", String(input.id));
  return `/talent-flow/facility?${q.toString()}`;
}
