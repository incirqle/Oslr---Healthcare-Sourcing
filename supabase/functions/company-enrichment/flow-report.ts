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
import { classifyRole } from "./roles.ts";
import type { TalentFlowPerson } from "./talent-flow.ts";

export const FLOW_MONTHS = 60;
/** People read each way. 2 × 200 × 0.03 = 12 provider credits at most per report. */
export const FLOW_LIMIT = 200;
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

function titleConditions(field: string, spec: FlowSpec): Filter[] {
  if (spec.group) {
    const def = GROUP_DEFS[spec.group];
    return [
      { op: "or", conditions: def.any.map((v) => ({ field, type: "[.]", value: v })) },
      ...def.not.map((v) => ({ field, type: "(!)", value: v })),
    ];
  }
  return [{ op: "or", conditions: spec.titles.map((v) => ({ field, type: "(.)", value: v })) }];
}

const CUR = "experience.employment_details.current";
const ANY = "experience.employment_details";

/** Joined: a current job here in the role, started in the window. Left: a job here in the role that ended in the window, no current job here. */
export function flowFilters(m: EntityMatcher, since: string, spec: FlowSpec): { hires: Filter; departures: Filter } {
  const arm = (base: string, extra: Filter[]) => {
    const all = [...extra, ...titleConditions(`${base}.title`, spec)];
    const byId = { op: "and", conditions: [{ field: `${base}.company_id`, type: "in", value: [...m.ids] }, ...all] };
    if (!m.phrase) return byId;
    return { op: "or", conditions: [byId, { op: "and", conditions: [{ field: `${base}.company_name`, type: "[.]", value: m.phrase }, ...all] }] };
  };
  return {
    hires: arm(CUR, [{ field: `${CUR}.start_date`, type: "=>", value: since }]),
    departures: {
      op: "and",
      conditions: [
        arm(ANY, [{ field: `${ANY}.end_date`, type: "=>", value: since }]),
        { field: `${CUR}.company_id`, type: "not_in", value: [...m.ids] },
      ],
    },
  };
}

/** Staff whose title only mentions physicians ("Physician Contact Center Rep", "SVP Physician Services"). Live on HSS, 2026-12-30. */
const NOT_A_DOCTOR = /\b(rep|representative|contact center|call center|manager|practice (integration|management|operations)|physician services|trainer|vice president|vp|billing|scheduler|scheduling|coordinator|relations|recruit\w*|compensation|credentialing|informatics analyst)\b/;

/** The query is broad on purpose; this is the final word on whether the role at the facility fits the choice. */
export function fitsSpec(title: string | null | undefined, spec: FlowSpec): boolean {
  const t = String(title ?? "").toLowerCase();
  if (!t) return false;
  if (spec.group) {
    const accepts = GROUP_ACCEPTS[spec.group];
    if (spec.group === "doctors" && NOT_A_DOCTOR.test(t) && !/\b(surgeon|medical director)\b/.test(t)) return false;
    return !accepts || accepts.includes(classifyRole(t).group);
  }
  return spec.titles.some((x) => t.includes(x));
}

/** Where a move leads from or to: a training program, a healthcare employer, or something outside clinical work. */
export type PlaceKind = "training" | "employer" | "other";

const TRAINING_TITLE = /\b(resident|residency|fellow|fellowship|pgy-?\d?|chief resident|house ?staff|house officer|medical student|nursing student|student nurse|graduate nurse|trainee)\b/i;
const NOT_TRAINING_TITLE = /\b(fellow of|research fellow|program (manager|coordinator|director)|residency coordinator)\b/i;
const NOISE_NAME = /\b(fraternity|sorority|phi|sigma|kappa|alpha|delta|gamma|theta|omega|gym|fitness|crossfit|equinox|orangetheory|soulcycle|restaurant|grill|cafe|coffee|starbucks|bar|brewery|lululemon|nordstrom|target|walmart|amazon|self[- ]?employed|freelance|camp|church|ministr\w*|uber|lyft|doordash|nanny|babysit\w*|tutor\w*|lifeguard|real estate|realty|marketing|advertising|consulting|capital|bank|financial|insurance)\b/i;
const HEALTH_NAME = /\b(hospital\w*|health\w*|medical|medicine|clinic\w*|surg\w*|orthop\w*|care|physician\w*|nurs\w*|universit\w*|college|school|institute|cent(er|re)s?|associates|anesthesi\w*|radiolog\w*|va|veterans|kaiser|mayo|cancer|children'?s|pediatric\w*|rehab\w*|therap\w*|dental|pharm\w*|bio\w*|army|navy|air force|md|pllc|dermatolog\w*|cardio\w*|neuro\w*|urolog\w*|oncolog\w*|ortho|spine|sports medicine|urgent)\b/i;
const CLINICAL_GROUPS = new Set(["physician", "app", "crna", "trainee", "nursing", "therapy", "clinical_support"]);

export function placeKind(company: string | null | undefined, title: string | null | undefined): PlaceKind | null {
  const name = String(company ?? "").trim();
  if (!name) return null;
  const t = String(title ?? "");
  if (TRAINING_TITLE.test(t) && !NOT_TRAINING_TITLE.test(t)) return "training";
  if (CLINICAL_GROUPS.has(classifyRole(t).group)) return "employer";
  if (NOISE_NAME.test(name) && !HEALTH_NAME.test(name)) return "other";
  return HEALTH_NAME.test(name) ? "employer" : "other";
}

export interface FlowPerson extends TalentFlowPerson {
  /** Joined: what the place they came from was. Left: what the place they went to is. Null when no place is listed. */
  place_kind: PlaceKind | null;
  /** Left only: whole months between first starting here and leaving. */
  tenure_months: number | null;
}

function monthsBetween(a: string | null | undefined, b: string | null | undefined): number | null {
  const x = Date.parse(String(a ?? "")), y = Date.parse(String(b ?? ""));
  if (!Number.isFinite(x) || !Number.isFinite(y) || y <= x) return null;
  return Math.max(1, Math.round((y - x) / (30.44 * 86_400_000)));
}

/** Keep the people whose role at the facility fits the choice, and label each move. */
export function shapeFlow(people: TalentFlowPerson[], direction: "hires" | "departures", spec: FlowSpec): { people: FlowPerson[]; other_role: number } {
  const out: FlowPerson[] = [];
  let other = 0;
  for (const p of people) {
    const roleTitle = direction === "hires" ? p.current_title : p.previous_title;
    if (!fitsSpec(roleTitle, spec)) { other++; continue; }
    out.push({
      ...p,
      place_kind: direction === "hires" ? placeKind(p.previous_company, p.previous_title) : placeKind(p.current_company, p.current_title),
      tenure_months: direction === "departures" ? monthsBetween(p.stint_start_date, p.previous_end_date) : null,
    });
  }
  return { people: out, other_role: other };
}
