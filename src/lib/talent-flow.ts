/**
 * Talent Flow: every number and chart on the report page, computed from the
 * one saved pull. Pure, so a saved report reads the same forever and
 * changing a filter never asks the server for anything. talent-flow.test.ts
 */

export type PlaceKind = "training" | "employer" | "other";
/** How a joiner arrived: hired from outside, kept on after training here, or already on staff and changed title. */
export type HireMove = "external" | "homegrown" | "internal";
/** The rules the page expects a report to have been read with. Older reports are offered an update. */
export const FLOW_RULES = 3;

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
  move?: HireMove;
  subspecialty?: string | null;
  /** Whether the facility's own directory lists them today. Absent when there is no directory or the name can't be checked. */
  listed?: boolean;
  /** Left only: the profile never closed the job out; the directory is what shows they are gone. */
  left_by?: "directory";
}

/** What reading the facility's own public directory added to a report. */
export interface DirectoryCheck {
  source: string;
  url: string;
  listed: number;
  read_at: string;
  joined_checked: number;
  joined_listed: number;
  still_listed: number;
  found_left: number;
  unverified: number;
}

/** Reports read before the lanes existed hold only outside hires. */
export const moveOf = (p: FlowPerson): HireMove => p.move ?? "external";

export interface FlowExclusions {
  internal_move: number;
  side_role: number;
  non_employee: number;
  duplicate: number;
  no_target_entry: number;
  other_role: number;
  /** Profiles that name the facility but show no sign of being its staff. */
  unverified?: number;
  /** "Leavers" the facility's directory still lists. */
  still_listed?: number;
}

export interface FlowData {
  rules?: number;
  /** Every way the typed titles were searched for. Empty for a role group. */
  matched_titles?: string[];
  window_months: number;
  since: string;
  hires: FlowPerson[];
  departures: FlowPerson[];
  /** Residents and fellows who finished here and went elsewhere. Never counted as left. */
  alumni?: FlowPerson[];
  /** Null when the facility has no public directory we could read. Absent on reports read before the check existed. */
  directory?: DirectoryCheck | null;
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

/** What the page is looking at: a stretch counted back from the pull, or whole calendar years. */
export type Period = { kind: "rolling"; months: number } | { kind: "years"; from: number; to: number };
const asPeriod = (p: Period | number): Period => (typeof p === "number" ? { kind: "rolling", months: p } : p);

/** First and last month (as year × 12 + month) the period covers; never past the month the report was pulled. */
export function periodBounds(period: Period | number, anchorISO: string): [number, number] | null {
  const a = ym(anchorISO);
  if (!a) return null;
  const end = idx(a), p = asPeriod(period);
  return p.kind === "rolling" ? [end - p.months + 1, end] : [Math.min(p.from, p.to) * 12, Math.min(end, Math.max(p.from, p.to) * 12 + 11)];
}

export function periodLabel(period: Period): string {
  if (period.kind === "rolling") return `the last ${RANGES.find((r) => r.months === period.months)?.label ?? `${period.months} months`}`;
  return period.from === period.to ? String(period.from) : `${Math.min(period.from, period.to)} to ${Math.max(period.from, period.to)}`;
}

/** Calendar years the pull covers. The first is left out when the pull only caught its tail end. */
export function yearsOf(data: FlowData): number[] {
  const a = ym(data.since), b = ym(data.pulled_at);
  if (!a || !b) return [];
  const out: number[] = [];
  for (let y = a[1] <= 1 ? a[0] : a[0] + 1; y <= b[0]; y++) out.push(y);
  return out;
}

export interface FlowSlice {
  /** New to the role here: hired from outside, or kept on after training here. */
  hires: FlowPerson[];
  /** Already on staff and changed title. Shown, never counted as joined. */
  internal: FlowPerson[];
  departures: FlowPerson[];
  /** Finished training here and moved on. Shown, never counted as left. */
  alumni: FlowPerson[];
}

export function sliceFlow(data: FlowData, period: Period | number): FlowSlice {
  const bounds = periodBounds(period, data.pulled_at);
  const keep = (date: (p: FlowPerson) => string | null) => (p: FlowPerson) => {
    const d = ym(date(p));
    return !!d && !!bounds && idx(d) >= bounds[0] && idx(d) <= bounds[1];
  };
  const started = data.hires.filter(keep(joinedOn));
  return { hires: started.filter((p) => moveOf(p) !== "internal"), internal: started.filter((p) => moveOf(p) === "internal"), departures: data.departures.filter(keep(leftOn)), alumni: (data.alumni ?? []).filter(keep(leftOn)) };
}

export const placeName = (p: FlowPerson, side: Side) => (side === "from" ? p.previous_company : p.current_company)?.trim() || null;
export const placeKey = (name: string) => name.toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ").trim();

export const HOME_KEY = "__home", UNLISTED_KEY = "__unlisted", REST_KEY = "__rest", OTHER_KEY = "__other";

/** The one row a person belongs to on a side: the place, "trained here", or "not listed". Every person has exactly one. */
export function placeKeyOf(p: FlowPerson, side: Side): string {
  if (side === "from" && moveOf(p) === "homegrown") return `from:${HOME_KEY}`;
  const name = placeName(p, side);
  return `${side}:${name ? placeKey(name) : UNLISTED_KEY}`;
}

export interface PlaceNode {
  key: string;
  name: string;
  count: number;
  logo: string | null;
  domain: string | null;
  kind: PlaceKind;
  /** Left side only meaningful for destinations: average months people spent here before going there. */
  avgTenure: number | null;
  /** Rows that are not one outside place: trained here, several places added up, or nothing listed. */
  special?: "home" | "rest" | "other" | "unlisted";
  /** The rows added up into this one. */
  keys?: string[];
}

/** Where people came from (side "from", over joiners) or went (side "to", over leavers), largest first. People with no place listed are not in it. */
export function places(list: FlowPerson[], side: Side, kinds?: readonly PlaceKind[]): PlaceNode[] {
  const m = new Map<string, PlaceNode & { tenures: number[]; kinds: Record<string, number> }>();
  for (const p of list) {
    const key = placeKeyOf(p, side);
    if (key.endsWith(UNLISTED_KEY)) continue;
    const home = key.endsWith(HOME_KEY);
    const n = m.get(key) ?? { key, name: placeName(p, side) ?? "Trained here", count: 0, logo: null, domain: null, kind: "employer" as PlaceKind, avgTenure: null, tenures: [], kinds: {}, ...(home ? { special: "home" as const } : {}) };
    n.count++;
    n.logo ??= (side === "from" ? p.previous_company_logo : p.current_company_logo) ?? null;
    n.domain ??= (side === "from" ? p.previous_company_domain : p.current_company_domain) ?? null;
    const kind = home ? "training" : p.place_kind ?? "employer";
    n.kinds[kind] = (n.kinds[kind] ?? 0) + 1;
    if (typeof p.tenure_months === "number") n.tenures.push(p.tenure_months);
    m.set(key, n);
  }
  const out: PlaceNode[] = [];
  for (const n of m.values()) {
    // A place is what most of its people were there for: a hospital that mostly sent fellows is a training pipeline.
    const kind = (Object.entries(n.kinds).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "employer") as PlaceKind;
    if (kinds && !kinds.includes(kind)) continue;
    out.push({ key: n.key, name: n.name, count: n.count, logo: n.logo, domain: n.domain, kind, avgTenure: n.tenures.length ? Math.round(n.tenures.reduce((a, b) => a + b, 0) / n.tenures.length) : null, ...(n.special ? { special: n.special } : {}) });
  }
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const addUp = (nodes: PlaceNode[], key: string, name: string, special: "rest" | "other"): PlaceNode =>
  ({ key, name, count: nodes.reduce((n, x) => n + x.count, 0), logo: null, domain: null, kind: special === "other" ? "other" : "employer", avgTenure: null, special, keys: nodes.map((n) => n.key) });

/** The top places plus one row for everything else, so the chart always adds up. */
export function withRest(nodes: PlaceNode[], limit: number, side: Side): PlaceNode[] {
  if (nodes.length <= limit) return nodes;
  const rest = nodes.slice(limit - 1);
  return [...nodes.slice(0, limit - 1), addUp(rest, `${side}:${REST_KEY}`, `${rest.length} smaller ${side === "from" ? "feeders" : "destinations"}`, "rest")];
}

/**
 * The pipeline's rows for one side. Every person lands in exactly one row,
 * so the rows add up to the number in the middle: the largest clinical
 * places, the smaller ones added up, places outside clinical work added up,
 * and people whose profile lists nothing on that side.
 */
export function pipelineRows(list: FlowPerson[], side: Side, limit: number): PlaceNode[] {
  const all = places(list, side);
  const outside = all.filter((n) => n.kind === "other");
  const rows = withRest(all.filter((n) => n.kind !== "other"), limit, side);
  if (outside.length) rows.push(addUp(outside, `${side}:${OTHER_KEY}`, "Outside clinical work", "other"));
  const none = unlisted(list, side);
  if (none) rows.push({ key: `${side}:${UNLISTED_KEY}`, name: side === "from" ? "Previous employer not listed" : "New employer not listed", count: none, logo: null, domain: null, kind: "employer", avgTenure: null, special: "unlisted" });
  return rows;
}

/** The people behind one row, single place or several added up. */
export function peopleAt(list: FlowPerson[], side: Side, node: Pick<PlaceNode, "key" | "keys">): FlowPerson[] {
  const keys = new Set(node.keys ?? [node.key]);
  return list.filter((p) => keys.has(placeKeyOf(p, side)));
}

/** People with no listed place on that side ("previous employer not listed"). */
export const unlisted = (list: FlowPerson[], side: Side) => list.filter((p) => placeKeyOf(p, side).endsWith(UNLISTED_KEY)).length;

export type Stage = "Fellowship" | "Residency" | "Chief residency" | "School" | "Training";
/** What kind of training a title names. */
export function trainingStage(title: string | null | undefined): Stage {
  const t = String(title ?? "").toLowerCase();
  if (/\bchief resident\b/.test(t)) return "Chief residency";
  if (/\bfellow(ship)?\b/.test(t)) return "Fellowship";
  if (/\b(resident|residency|pgy-?\d?|house ?staff|house officer)\b/.test(t)) return "Residency";
  if (/\bstudent\b/.test(t)) return "School";
  return "Training";
}

/** Joiners who came straight from training, here or elsewhere. */
export const fromTraining = (list: FlowPerson[]) => list.filter((p) => moveOf(p) === "homegrown" || (!!placeName(p, "from") && p.place_kind === "training"));
/** "2 fellowship, 1 residency" for the people behind a training row. */
export function stageMix(list: FlowPerson[]): string {
  const m = new Map<Stage, number>();
  for (const p of list) { const s = trainingStage(p.previous_title); m.set(s, (m.get(s) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", ");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface Bucket { label: string; joined: number; left: number; net: number; /** First and last month the bar covers. */ from: number; to: number }

/** Joined and left over time, oldest first: by month up to a year, by quarter up to five, by year beyond or across several calendar years. */
export function timeline(data: FlowData, period: Period | number): Bucket[] {
  const p = asPeriod(period);
  const bounds = periodBounds(p, data.pulled_at);
  if (!bounds) return [];
  const span = bounds[1] - bounds[0] + 1;
  const size = span <= 12 ? 1 : p.kind === "years" && span > 36 ? 12 : 3;
  const slot = (i: number) => Math.floor(i / size);
  const rows = new Map<number, Bucket>();
  for (let s = slot(bounds[0]); s <= slot(bounds[1]); s++) {
    const label = size === 12 ? String(s) : size === 3 ? `Q${(s % 4) + 1} '${String(Math.floor(s / 4)).slice(2)}` : `${MONTHS[s % 12]} '${String(Math.floor(s / 12)).slice(2)}`;
    rows.set(s, { label, joined: 0, left: 0, net: 0, from: Math.max(bounds[0], s * size), to: Math.min(bounds[1], s * size + size - 1) });
  }
  const { hires, departures } = sliceFlow(data, p);
  const add = (list: FlowPerson[], date: (p: FlowPerson) => string | null, key: "joined" | "left") => {
    for (const x of list) {
      const d = ym(date(x));
      const row = d ? rows.get(slot(idx(d))) : undefined;
      if (row) row[key]++;
    }
  };
  add(hires, joinedOn, "joined");
  add(departures, leftOn, "left");
  return [...rows.values()].map((r) => ({ ...r, net: r.joined - r.left }));
}

/** The people behind one bar of the timeline. */
export function inBucket(list: FlowPerson[], date: (p: FlowPerson) => string | null, b: Pick<Bucket, "from" | "to">): FlowPerson[] {
  return list.filter((p) => { const d = ym(date(p)); return !!d && idx(d) >= b.from && idx(d) <= b.to; });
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
export function tenureSpread(departures: FlowPerson[]): { rows: { label: string; count: number; people: FlowPerson[] }[]; known: number; unknown: FlowPerson[]; median: number | null } {
  const timed = departures.filter((p) => typeof p.tenure_months === "number");
  const rows = TENURE_BUCKETS.map((b, i) => {
    const people = timed.filter((p) => p.tenure_months! < b.max && p.tenure_months! >= (i ? TENURE_BUCKETS[i - 1].max : 0));
    return { label: b.label, count: people.length, people };
  });
  return { rows, known: timed.length, unknown: departures.filter((p) => typeof p.tenure_months !== "number"), median: median(timed.map((p) => p.tenure_months!)) };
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
  training: { from: "Straight from training", to: "Went into training" },
  other: { from: "Outside clinical work", to: "Outside clinical work" },
};

/** One person's bucket on a side. Someone kept on after training here came from training. */
export function kindOf(p: FlowPerson, side: Side): PlaceKind | "unlisted" {
  if (side === "from" && moveOf(p) === "homegrown") return "training";
  return placeName(p, side) ? p.place_kind ?? "employer" : "unlisted";
}

/** How the people on one side split: employers, training, other, and not listed. */
export function kindMix(list: FlowPerson[], side: Side): { key: PlaceKind | "unlisted"; label: string; count: number }[] {
  const n: Record<string, number> = { employer: 0, training: 0, other: 0, unlisted: 0 };
  for (const p of list) n[kindOf(p, side)]++;
  return [
    { key: "employer" as const, label: KIND_LABEL.employer[side], count: n.employer },
    { key: "training" as const, label: KIND_LABEL.training[side], count: n.training },
    { key: "other" as const, label: KIND_LABEL.other[side], count: n.other },
    { key: "unlisted" as const, label: "Not listed", count: n.unlisted },
  ].filter((x) => x.count > 0);
}

/** Specialties (or the narrower focus) named in the titles, largest first. */
export function specialtyMix(list: FlowPerson[], limit = 8, field: "specialty" | "subspecialty" = "specialty"): { label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const p of list) { const v = p[field]; if (v) m.set(v, (m.get(v) ?? 0) + 1); }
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
