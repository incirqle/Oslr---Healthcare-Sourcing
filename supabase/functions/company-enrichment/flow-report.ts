/**
 * flow-report.ts: the Talent Flow report for one facility and one role
 * choice (a role group, or the exact titles a user typed). Pure: no I/O
 * (flow-report.test.ts). The handler in index.ts runs the searches and
 * saves the result to talent_flow_reports, where it stays for good.
 *
 * A report is pulled once: who joined and who left over the last five
 * years in that role, up to FLOW_LIMIT people each way. Every chart on the
 * page (time ranges, feeders, destinations, tenure) is computed in the
 * browser from this one saved pull, so reopening never costs anything.
 */

import type { EntityMatcher } from "./matching.ts";
import { GROUP_DEFS, isPullGroup, type PullGroup } from "./groups.ts";
import { GROUP_ACCEPTS } from "./roster.ts";
import { classifyRole, SPECIALTY_PATTERNS } from "./roles.ts";
import { matchSubspecialty } from "../_shared/clinician-engine/clinical-vocabulary.ts";
import { type HireMove, isTrainingTitle, type TalentFlowPerson } from "./talent-flow.ts";

export const FLOW_MONTHS = 60;
/** People read each way, and once more for the directory check. 3 × 300 × 0.03 = 27 provider credits at most per report. */
export const FLOW_LIMIT = 300;
/**
 * The matching and counting rules a report was built with. Bump when they
 * change what a report contains; the page then offers to update older reports.
 * 2 (2026-12-30): spelling variants and title families, fellows who stayed on
 * and title changes kept and labelled, previous employer found across gaps.
 * 3 (2026-12-30): leavers no longer lost to the doctors exclusions or an old
 * affiliation, destinations found without dates, and the facility's own
 * directory checked: who the profiles say is here but the directory does not.
 */
export const FLOW_RULES = 3;
export const FLOW_PAGE = 100;
export const MAX_TITLES = 8;

// deno-lint-ignore no-explicit-any
type Filter = any;

export interface FlowSpec {
  group: PullGroup | null;
  /** Lowercased title phrases; a role matches when its title contains any one. */
  titles: string[];
}

/** A role group, or 1 to 8 typed titles. Anything else is rejected. */
export function parseSpec(body: { group?: unknown; titles?: unknown }): FlowSpec | null {
  const titles = Array.isArray(body?.titles)
    ? [...new Set((body.titles as unknown[])
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.toLowerCase().replace(/[^a-z0-9&.,'\/ -]/g, " ").replace(/\s+/g, " ").trim())
      .filter((t) => t.length >= 2 && t.length <= 60))].slice(0, MAX_TITLES)
    : [];
  if (titles.length) return { group: null, titles: titles.sort() };
  if (isPullGroup(body?.group)) return { group: body.group, titles: [] };
  return null;
}

export function specKey(spec: FlowSpec): string {
  return spec.group ? `g:${spec.group}` : `t:${spec.titles.join("|")}`;
}

const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function specLabel(spec: FlowSpec): string {
  if (spec.group) return GROUP_DEFS[spec.group].label;
  return spec.titles.map(titleCase).join(", ");
}

/** The two spellings of the same word: a typed "orthopedic" must also find "Orthopaedic". */
const SPELLINGS: ReadonlyArray<[RegExp, string, string]> = [
  [/orthopa?edi/g, "orthopedi", "orthopaedi"],
  [/pa?ediatri/g, "pediatri", "paediatri"],
  [/ana?esthe/g, "anesthe", "anaesthe"],
  [/gyna?ecolog/g, "gynecolog", "gynaecolog"],
  [/ha?ematolog/g, "hematolog", "haematolog"],
];

export function spellings(title: string): string[] {
  let out = [title];
  for (const [re, a, b] of SPELLINGS) {
    if (!new RegExp(re.source).test(title)) continue;
    out = out.flatMap((t) => [t.replace(re, a), t.replace(re, b)]);
  }
  return [...new Set(out)];
}

/** "Associate Attending Orthopaedic Surgeon" is a surgeon: academic rank words are not "assistant" jobs. */
const stripRank = (t: string) => t.replace(/\b(assistant|associate)\s+(?=(attending|professor|clinical professor|scientist|chief|chair|director|physician in chief|surgeon in chief))/g, "");
const ACADEMIC_DOCTOR = /\b(professor|chair(man|woman)?|chief|attending)\b.*\b(surgery|medicine|an(a)?esthesiology|radiology|orthop(a)?edics?|neurology|p(a)?ediatrics|rheumatology|physiatry)\b/;
/** Staff whose title only mentions physicians ("Physician Contact Center Rep", "SVP Physician Services"). Live on HSS, 2026-12-30. */
const NOT_A_DOCTOR = /\b(rep|representative|contact center|call center|manager|practice (integration|management|operations)|physician services|trainer|vice president|vp|billing|scheduler|scheduling|coordinator|relations|recruit\w*|compensation|credentialing|informatics analyst|administrative|secretary|research (assistant|associate|coordinator)|engagements?|extender|outreach|community|business development|sales|marketing|liaison|speech|nurse|pharmac\w*|doctor of (pharmacy|physical therapy|nursing|chiropractic|education|philosophy)|dental|dentist|veterinar\w*|senior director|executive director)\b/;

/** A practising physician or surgeon by title, academic rank included; trainees, PAs and office staff are not. */
export function isDoctorTitle(title: string): boolean {
  const t = stripRank(title.toLowerCase());
  if (NOT_A_DOCTOR.test(t) && !/\b(surgeon|medical director)\b/.test(t)) return false;
  const g = classifyRole(t).group;
  return g === "physician" || (g === "other" && ACADEMIC_DOCTOR.test(t));
}

const ORTHO_AREA = /\b(spine|spinal|hand|upper extremity|joint|arthroplasty|adult reconstruction|shoulder|elbow|foot|ankle|hip|knee|sports|trauma|limb|scoliosis)\b/;

/**
 * Title families. A typed title that names one searches every way that job is
 * written, and only people who really hold it count.
 * Why (HSS audit, 2026-12-30): "orthopedic surgeon" found 2 hires. The same
 * facility's doctors report held 16: "Orthopaedic Surgeon", "Hand and Upper
 * Extremity Surgeon", "Spinal Surgeon", "Sports Medicine and Shoulder Surgeon".
 */
interface Family { when: RegExp; phrases: string[]; fits: (title: string) => boolean }
const FAMILIES: readonly Family[] = [
  {
    when: /^orthop(a)?edi(c|cs)?( (surgeon|surgeons|surgery))?$|^orthop(a)?edists?$|^ortho surgeons?$/,
    phrases: [
      "orthopedic", "orthopaedic", "orthopedist", "orthopaedist", "spine surgeon", "spinal surgeon", "hand surgeon", "upper extremity",
      "joint replacement", "adult reconstruction", "arthroplasty", "shoulder surgeon", "foot and ankle", "sports medicine", "hip surgeon", "knee surgeon",
    ],
    fits: (t) => isDoctorTitle(t) && (/orthop(a)?edi/.test(t) || (/\bsurg(eon|ery|ical)\b/.test(t) && ORTHO_AREA.test(t))),
  },
  {
    when: /^(spine|spinal) (surgeon|surgeons|surgery)$/,
    phrases: ["spine surgeon", "spinal surgeon", "spine surgery", "spinal surgery"],
    fits: (t) => isDoctorTitle(t) && /\bspin(e|al)\b/.test(t),
  },
  {
    when: /^(nurse practitioners?|aprn|nps?)$/,
    phrases: ["nurse practitioner", "aprn", "fnp", "np-c", "agnp", "acnp", "pnp"],
    fits: (t) => classifyRole(t).group === "app" && !/\b(physician (assistant|associate)|pa-c)\b/.test(t),
  },
  {
    when: /^(physician (assistant|associate)s?|pa-c|pas?)$/,
    phrases: ["physician assistant", "physician associate", "pa-c"],
    fits: (t) => /\b(physician (assistant|associate)|pa-c)\b/.test(t) && !/\b(student|recruit\w*)\b/.test(t),
  },
  {
    when: /^(crnas?|nurse an(a)?esthetists?|nurse an(a)?esthesiologists?)$/,
    phrases: ["crna", "nurse anesthetist", "nurse anaesthetist", "nurse anesthesiologist"],
    fits: (t) => classifyRole(t).group === "crna",
  },
];

const familyOf = (title: string) => FAMILIES.find((f) => f.when.test(title)) ?? null;

/** Every phrase the search looks for, for one typed title or all of them. */
export function searchPhrases(spec: FlowSpec): string[] {
  return [...new Set(spec.titles.flatMap((t) => familyOf(t)?.phrases ?? spellings(t)))];
}

/** The plain "assistant" and "associate" exclusions hide "Associate Attending Orthopaedic Surgeon"; name the jobs meant instead. */
const FLOW_NOT: Partial<Record<PullGroup, string[]>> = {
  doctors: [
    "physician assistant", "physician associate", "medical assistant", "surgical assistant", "research assistant", "research associate",
    "administrative assistant", "executive assistant", "clinical assistant", "liaison", "recruit", "sourcing", "scribe", "student", "technologist",
    "coordinator", "navigator", "resident", "fellow", "physical therap", "relations",
  ],
};

function titleConditions(field: string, spec: FlowSpec, exclusions = true): Filter[] {
  if (spec.group) {
    const def = GROUP_DEFS[spec.group];
    return [
      { op: "or", conditions: def.any.map((v) => ({ field, type: "[.]", value: v })) },
      ...(exclusions ? (FLOW_NOT[spec.group] ?? def.not).map((v) => ({ field, type: "(!)", value: v })) : []),
    ];
  }
  return [{ op: "or", conditions: searchPhrases(spec).map((v) => ({ field, type: "(.)", value: v })) }];
}

const CUR = "experience.employment_details.current";
const PAST = "experience.employment_details.past";

/**
 * Joined: a current job here in the role, started in the window. Left: a job
 * here in the role that ended in the window. Current: everyone the profiles
 * say holds the role here today, for the directory check.
 * Why the left side carries no exclusions and no "not here now" (HSS audit,
 * 2026-12-30): over a whole work history "no title with resident or fellow"
 * rules out nearly every doctor (23 came back, fewer than orthopedic surgeons
 * alone), and an old affiliation left on a profile hid people who had moved.
 * The classifier has the last word on both.
 */
export function flowFilters(m: EntityMatcher, since: string, spec: FlowSpec): { hires: Filter; departures: Filter; current: Filter } {
  const arm = (base: string, extra: Filter[]) => {
    const all = [...extra, ...titleConditions(`${base}.title`, spec, base === CUR)];
    const byId = { op: "and", conditions: [{ field: `${base}.company_id`, type: "in", value: [...m.ids] }, ...all] };
    if (!m.phrase) return byId;
    return { op: "or", conditions: [byId, { op: "and", conditions: [{ field: `${base}.company_name`, type: "[.]", value: m.phrase }, ...all] }] };
  };
  return {
    hires: arm(CUR, [{ field: `${CUR}.start_date`, type: "=>", value: since }]),
    departures: arm(PAST, [{ field: `${PAST}.end_date`, type: "=>", value: since }]),
    current: arm(CUR, []),
  };
}

/** The query is broad on purpose; this is the final word on whether the role at the facility fits the choice. */
export function fitsSpec(title: string | null | undefined, spec: FlowSpec): boolean {
  const t = String(title ?? "").toLowerCase();
  if (!t) return false;
  if (spec.group) {
    if (spec.group === "doctors") return isDoctorTitle(t);
    const accepts = GROUP_ACCEPTS[spec.group];
    return !accepts || accepts.includes(classifyRole(t).group);
  }
  return spec.titles.some((x) => {
    const fam = familyOf(x);
    return fam ? fam.fits(t) : spellings(x).some((v) => t.includes(v));
  });
}

/** Where a move leads from or to: a training program, a healthcare employer, or something outside clinical work. */
export type PlaceKind = "training" | "employer" | "other";

const NOISE_NAME = /\b(fraternity|sorority|phi|sigma|kappa|alpha|delta|gamma|theta|omega|gym|fitness|crossfit|equinox|orangetheory|soulcycle|restaurant|grill|cafe|coffee|starbucks|bar|brewery|lululemon|nordstrom|target|walmart|amazon|self[- ]?employed|freelance|camp|church|ministr\w*|uber|lyft|doordash|nanny|babysit\w*|tutor\w*|lifeguard|real estate|realty|marketing|advertising|consulting|capital|bank|financial|insurance)\b/i;
const HEALTH_NAME = /\b(hospital\w*|health\w*|medical|medicine|clinic\w*|surg\w*|orthop\w*|care|physician\w*|nurs\w*|universit\w*|college|school|institute|cent(er|re)s?|associates|anesthesi\w*|radiolog\w*|va|veterans|kaiser|mayo|cancer|children'?s|pediatric\w*|rehab\w*|therap\w*|dental|pharm\w*|bio\w*|army|navy|air force|md|pllc|dermatolog\w*|cardio\w*|neuro\w*|urolog\w*|oncolog\w*|ortho|spine|sports medicine|urgent)\b/i;
const CLINICAL_GROUPS = new Set(["physician", "app", "crna", "trainee", "nursing", "therapy", "clinical_support"]);

export function placeKind(company: string | null | undefined, title: string | null | undefined): PlaceKind | null {
  const name = String(company ?? "").trim();
  if (!name) return null;
  const t = String(title ?? "");
  if (isTrainingTitle(t)) return "training";
  if (CLINICAL_GROUPS.has(classifyRole(t).group)) return "employer";
  if (NOISE_NAME.test(name) && !HEALTH_NAME.test(name)) return "other";
  return HEALTH_NAME.test(name) ? "employer" : "other";
}

export interface FlowPerson extends TalentFlowPerson {
  /** Joined: what the place they came from was. Left: what the place they went to is. Null when no place is listed. */
  place_kind: PlaceKind | null;
  /** Left only: whole months between first starting here and leaving. */
  tenure_months: number | null;
  /** Narrower focus named in the title ("Spine", "Hand & Upper Extremity"). */
  subspecialty: string | null;
  /** Whether the facility's own directory lists them today. Absent when there is no directory or the name cannot be checked. */
  listed?: boolean;
  /** Left only: "directory" when the profile never closed the job out and the directory is what shows they are gone; the date is when the new job began. */
  left_by?: "directory";
}

/** Subspecialty titles rarely name the parent ("Spinal Surgeon"); the report still files them under it. */
const PARENT_LABEL: Record<string, string> = {
  orthopedic: "Orthopaedics", anesthesiology: "Anesthesiology", neurology: "Neurology", cardiology: "Cardiology", dermatology: "Dermatology",
  gastroenterology: "Gastroenterology", pediatrics: "Pediatrics", "obstetrics and gynecology": "OB/GYN",
};

export function flowSpecialty(title: string | null | undefined): { specialty: string | null; subspecialty: string | null } {
  const t = String(title ?? "").toLowerCase();
  const role = classifyRole(t);
  const sub = matchSubspecialty(t);
  // Academic titles ("Professor of Orthopaedic Surgery") name the specialty without the word physician.
  let specialty = role.specialty ?? SPECIALTY_PATTERNS.find(([re]) => re.test(t))?.[1] ?? (sub ? PARENT_LABEL[sub.def.parent] ?? null : null);
  if ((!specialty || specialty === "Sports medicine") && /\bsurg(eon|ery|ical)\b/.test(t) && ORTHO_AREA.test(t)) specialty = "Orthopaedics";
  return { specialty, subspecialty: sub?.def.label ?? null };
}

function monthsBetween(a: string | null | undefined, b: string | null | undefined): number | null {
  const x = Date.parse(String(a ?? "")), y = Date.parse(String(b ?? ""));
  if (!Number.isFinite(x) || !Number.isFinite(y) || y <= x) return null;
  return Math.max(1, Math.round((y - x) / (30.44 * 86_400_000)));
}

/** Keep the people whose role at the facility fits the choice, and label each move. */
export function shapeFlow(people: TalentFlowPerson[], direction: "hires" | "departures", spec: FlowSpec): { people: FlowPerson[]; other_role: number; moves: Record<HireMove, number> } {
  const out: FlowPerson[] = [];
  let other = 0;
  const moves: Record<HireMove, number> = { external: 0, homegrown: 0, internal: 0 };
  for (const p of people) {
    const roleTitle = direction === "hires" ? p.current_title : p.previous_title;
    if (!fitsSpec(roleTitle, spec)) { other++; continue; }
    if (direction === "hires") moves[p.move ?? "external"]++;
    out.push({
      ...p,
      ...flowSpecialty(roleTitle),
      place_kind: direction === "hires" ? (p.move === "homegrown" ? "training" : placeKind(p.previous_company, p.previous_title)) : placeKind(p.current_company, p.current_title),
      tenure_months: direction === "departures" ? monthsBetween(p.stint_start_date, p.previous_end_date) : null,
    });
  }
  return { people: out, other_role: other, moves };
}

/** Roles a facility's public directory usually lists: doctors and advanced practice providers. Nurses and office staff never are. */
export function checksDirectory(spec: FlowSpec): boolean {
  if (spec.group) return spec.group === "doctors" || spec.group === "apps";
  return spec.titles.length > 0 && spec.titles.every((t) => !!familyOf(t) || isDoctorTitle(t));
}
