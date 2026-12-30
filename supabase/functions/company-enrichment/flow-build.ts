/**
 * flow-build.ts: reads one Talent Flow report. The searches and the site
 * read are passed in, so the whole build runs in a test or a probe with no
 * server (flow-build.test.ts).
 *
 * Three reads at most: who joined, who left, and the facility's own public
 * directory (free). The directory is the better word on who is there today
 * (HSS, 2026-12-30: of 600 profiles naming a current doctor job there, 96
 * were on its directory of 495; the rest were stale or not real staff), so
 * it corrects both sides:
 *  - a "leaver" still on the directory with no new employer did not leave
 *    (Lou Bridges stepped down as chair and stayed);
 *  - someone whose profile still names the facility beside a newer main job,
 *    and who is not on the directory, did leave without saying so;
 *  - a profile with a bare "Doctor" title that the directory does not list
 *    is not counted at all.
 */

import type { EntityMatcher } from "./matching.ts";
import { type Directory, directoryIndex, type Listing } from "./directory.ts";
import { checksDirectory, fitsSpec, isDoctorTitle, FLOW_LIMIT, FLOW_MONTHS, FLOW_RULES, flowFilters, type FlowPerson, type FlowSpec, searchPhrases, shapeFlow } from "./flow-report.ts";
import { classifyAll, classifyCurrent, classifyHire, type ExclusionCounts, isTrainingTitle, personKey, type TalentFlowPerson } from "./talent-flow.ts";

// deno-lint-ignore no-explicit-any
type Any = any;

export interface FlowDeps {
  search: (body: Record<string, unknown>, limit: number) => Promise<{ rows: Any[]; total: number | null }>;
  directory: (domain: string) => Promise<Directory | null>;
  fields: string[];
  now?: () => Date;
}

/** A title that says nothing ("Doctor", "Medical Doctor", "Surgeon"): what profiles that only name a famous hospital use. */
const BARE_TITLE = /^(dr\.?|md|medical doctor|doctor of medicine|doctors?|physicians?|surgeons?|general (surgeon|physician|practitioner))$/i;
const inUS = (country: string | null | undefined) => !country || /^(united states|usa|us|u\.s\.a?\.?)$/i.test(country.trim());

/**
 * Not a member of staff by any sign we have. Why (HSS, 2026-12-30): profiles
 * abroad and bare-title profiles naming the hospital were a fifth of the
 * leavers (a urologist in Iran, a vascular surgeon in Kuwait; HSS has neither).
 * Joined: with a directory, absent from it and either a bare title or living
 * abroad; without one, both. Left (no directory can vouch for someone gone):
 * abroad with a bare title or under a year here.
 */
export function unverified(side: "joined" | "left", p: { title: string | null | undefined; country?: string | null; tenure_months?: number | null }, listing: Listing | null): boolean {
  const bare = BARE_TITLE.test(String(p.title ?? "").trim());
  const abroad = !inUS(p.country);
  if (side === "left") return abroad && (bare || p.tenure_months == null || p.tenure_months < 12);
  if (listing === "listed") return false;
  return listing === "not_listed" ? bare || abroad : bare && abroad;
}

/** A leaver the directory still lists has not left, unless the exit is recent (directories lag) and they name a clinical job elsewhere. */
const DIRECTORY_LAG_DAYS = 365;

/**
 * Trainees who left: the role they ended here was a residency or fellowship
 * in the report's field. Kept apart from staff who left (HSS orthopedic
 * surgeons, 2026-12-30: 4 staff left in five years while 81 fellows and
 * residents finished and went on to other employers).
 */
export function shapeAlumni(people: TalentFlowPerson[], spec: FlowSpec): FlowPerson[] {
  const phrases = spec.group ? [] : searchPhrases(spec);
  const inField = (p: TalentFlowPerson) => {
    const t = String(p.previous_title ?? "").toLowerCase();
    // The people who run or support a program, and the therapy and nursing residencies, are not its doctors in training.
    if (/\b(director|coordinator|manager|administrat\w*|physical therap\w*|nurs\w*|pharmac\w*|psycholog\w*)\b/.test(t)) return false;
    if (spec.group) return spec.group === "doctors";
    return phrases.some((x) => t.includes(x)) || fitsSpec(p.current_title, spec);
  };
  const trainees = people.filter((p) => isTrainingTitle(p.previous_title) && inField(p));
  // Any title passes the role check here: these are trainees by definition, shaped like every other leaver.
  return shapeFlow(trainees, "departures", { group: "executive", titles: [] }).people;
}

export interface DirectoryCheck {
  /** Where the directory lives, e.g. "hss.edu/profiles/doctors". */
  source: string;
  url: string;
  /** People the directory lists today. */
  listed: number;
  read_at: string;
  /** Joiners checked against it, and how many it lists. */
  joined_checked: number;
  joined_listed: number;
  /** Leavers it still lists who name no new employer: not counted as left. */
  still_listed: number;
  /** Leavers found only through it: profile still names the facility, main job is elsewhere, not on the directory. */
  found_left: number;
  /** Profiles dropped as not real staff. */
  unverified: number;
}

function isoMonthsAgo(months: number, now: Date): string {
  const d = new Date(now);
  d.setMonth(d.getMonth() - months);
  return d.toISOString().slice(0, 10);
}

export async function buildFlowReport(m: EntityMatcher, domain: string | null, spec: FlowSpec, deps: FlowDeps) {
  const now = (deps.now ?? (() => new Date()))();
  const since = isoMonthsAgo(FLOW_MONTHS, now);
  const f = flowFilters(m, since, spec);
  const fits = (title: string | null) => fitsSpec(title, spec);
  const [h, d, dir] = await Promise.all([
    deps.search({ filters: f.hires, sorts: [{ field: "experience.employment_details.start_date", order: "desc" }], fields: deps.fields }, FLOW_LIMIT),
    deps.search({ filters: f.departures, fields: deps.fields }, FLOW_LIMIT),
    domain && checksDirectory(spec) ? deps.directory(domain).catch(() => null) : Promise.resolve(null),
  ]);
  const on = dir ? directoryIndex(dir) : null;
  const listing = (p: { name: string }): Listing | null => (on ? on(p.name) : null);

  // Flow mode keeps fellows who stayed on and title changes, labelled, so every joiner is accounted for.
  const hires = classifyAll(h.rows, m, since, "hires", { flow: true });
  const deps_ = classifyAll(d.rows, m, since, "departures", { flow: true, fits });
  const sh = shapeFlow(hires.people, "hires", spec);
  const sd = shapeFlow(deps_.people, "departures", spec);
  // The other half of "who have we lost": residents and fellows who finished here and went elsewhere.
  // A report about a training role itself (the trainees group, a typed "fellow") lists them as left instead.
  const aboutTraining = spec.group === "trainees" || spec.titles.some((t) => isTrainingTitle(t));
  const alumni = aboutTraining ? [] : shapeAlumni(deps_.people, spec);
  // Nobody is in both lists: a typed title such as "internal medicine" also matches "Internal Medicine Resident".
  if (!aboutTraining) sd.people = sd.people.filter((p) => !isTrainingTitle(p.previous_title));

  const check = { joined_checked: 0, joined_listed: 0, still_listed: 0, found_left: 0, unverified: 0 };
  const tag = <T extends TalentFlowPerson>(p: T, l: Listing | null): T => (l === "listed" || l === "not_listed" ? { ...p, listed: l === "listed" } : p);

  const joined: FlowPerson[] = [];
  const moves = { external: 0, homegrown: 0, internal: 0 };
  let hiresUnverified = 0;
  for (const p of sh.people) {
    const l = listing(p);
    if (unverified("joined", { title: p.current_title, country: p.country }, l)) { hiresUnverified++; continue; }
    if (l === "listed" || l === "not_listed") { check.joined_checked++; if (l === "listed") check.joined_listed++; }
    moves[p.move ?? "external"]++;
    joined.push(tag(p, l));
  }

  const left: FlowPerson[] = [];
  let depsUnverified = 0;
  for (const p of sd.people) {
    const l = listing(p);
    if (l !== "listed" && unverified("left", { title: p.previous_title, country: p.country, tenure_months: p.tenure_months }, l)) { depsUnverified++; continue; }
    if (l === "listed") {
      const recent = Date.parse(String(p.previous_end_date ?? "")) >= now.getTime() - DIRECTORY_LAG_DAYS * 86_400_000;
      const clinicalElsewhere = !!p.current_company && p.place_kind !== "other" && (isDoctorTitle(String(p.current_title ?? "")) || fits(p.current_title));
      if (!(recent && clinicalElsewhere)) { check.still_listed++; continue; }
    }
    left.push(tag(p, l));
  }

  // Came and went without closing the job out: the hire read returns them as "main job elsewhere".
  if (on) {
    const have = new Set(left.map((p) => p.linkedin_profile_url ?? p.name));
    const seen = new Set<string>();
    for (const row of h.rows) {
      const key = personKey(row);
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      const c = classifyHire(row, m, since, { flow: true });
      if (c.keep || c.reason !== "side_role") continue;
      const cur = classifyCurrent(row, m, fits);
      if (!cur || !cur.person.current_company || have.has(cur.person.linkedin_profile_url ?? cur.person.name)) continue;
      if (on(cur.person.name) !== "not_listed" || BARE_TITLE.test(String(cur.person.previous_title ?? "").trim())) continue;
      const end = cur.person.current_company_start_date;
      if (!end || end < since) continue;
      const shaped = shapeFlow([{ ...cur.person, previous_end_date: end }], "departures", spec).people[0];
      if (!shaped) continue;
      left.push({ ...shaped, listed: false, left_by: "directory" });
      check.found_left++;
    }
    left.sort((a, b) => String(b.previous_end_date ?? "").localeCompare(String(a.previous_end_date ?? "")));
  }
  check.unverified = hiresUnverified + depsUnverified;

  const directory: DirectoryCheck | null = dir
    ? { source: dir.source, url: dir.url, listed: dir.listed, read_at: now.toISOString(), ...check }
    : null;
  return {
    rules: FLOW_RULES,
    matched_titles: spec.group ? [] : searchPhrases(spec),
    moves,
    window_months: FLOW_MONTHS,
    since,
    hires: joined,
    departures: left,
    alumni,
    directory,
    hires_returned: h.rows.length,
    departures_returned: d.rows.length,
    hire_total_matched: h.total,
    departure_total_matched: d.total,
    excluded: {
      hires: { ...(hires.excluded as ExclusionCounts), other_role: sh.other_role, unverified: hiresUnverified },
      departures: { ...(deps_.excluded as ExclusionCounts), other_role: sd.other_role, unverified: depsUnverified, still_listed: check.still_listed },
    },
    pulled_at: now.toISOString(),
  };
}
