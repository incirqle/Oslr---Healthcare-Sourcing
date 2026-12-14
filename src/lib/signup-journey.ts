/** Step order and Back paths for the new-account journey (questions, buildup, reveal, plans). */
export type JourneyStep =
  | "hello" | "name" | "role" | "for" | "org" | "confirm" | "hires" | "jobs" | "ask" | "buildup" | "reveal" | "plans";

export interface JourneyState {
  hasName: boolean;
  hasCompany: boolean;
  hasJobs: boolean;
}

/** Progress dots shown on the card: name group, about you, where, roles, results, plans. */
export const JOURNEY_TOTAL = 6;
export function journeyProgress(step: JourneyStep): number {
  switch (step) {
    case "hello": case "name": return 1;
    case "role": case "for": return 2;
    case "org": case "confirm": case "hires": return 3;
    case "jobs": case "ask": return 4;
    case "buildup": case "reveal": return 5;
    case "plans": return 6;
  }
}

export function nextStep(step: JourneyStep, s: JourneyState): JourneyStep {
  switch (step) {
    case "hello": return s.hasName ? "role" : "name";
    case "name": return "role";
    case "role": return "for";
    case "for": return "org";
    case "org": return s.hasCompany ? "confirm" : "hires";
    case "confirm": return "hires";
    case "hires": return s.hasJobs ? "jobs" : "ask";
    case "jobs": case "ask": return "buildup";
    case "buildup": return "reveal";
    case "reveal": return "plans";
    case "plans": return "plans";
  }
}

export function prevStep(step: JourneyStep, s: JourneyState): JourneyStep {
  switch (step) {
    case "hello": return "hello";
    case "name": return "hello";
    case "role": return s.hasName ? "hello" : "name";
    case "for": return "role";
    case "org": return "for";
    case "confirm": return "org";
    case "hires": return s.hasCompany ? "confirm" : "org";
    case "jobs": return "hires";
    case "ask": return s.hasJobs ? "jobs" : "hires";
    // The buildup is a moment, not a place: Back skips over it.
    case "buildup": case "reveal": return s.hasJobs ? "jobs" : "ask";
    case "plans": return "reveal";
  }
}

export const JOB_ROLES = [
  "Physician recruiter", "In-house talent acquisition", "Practice administrator",
  "Physician or department leader", "Agency recruiter", "Executive or founder",
];
export const HIRE_TYPES = ["Physicians", "Surgeons", "Advanced practice (NP/PA)", "Nurses", "Nurse leaders", "CRNAs", "Allied health"];

/** Quick role ideas for "Which role should we fill first?", led by what they hire. */
const QUICK_BY_TYPE: Record<string, string[]> = {
  Physicians: ["Hospitalist", "Family medicine physician"],
  Surgeons: ["Orthopedic surgeon", "General surgeon"],
  "Advanced practice (NP/PA)": ["Nurse practitioner", "Physician assistant"],
  Nurses: ["Registered nurse", "ICU nurse"],
  "Nurse leaders": ["Nurse manager", "Director of nursing"],
  CRNAs: ["CRNA"],
  "Allied health": ["Physical therapist", "Respiratory therapist"],
};
/** Specialty words seen in an employer's own postings lead the physician and surgeon ideas. */
const SPECIALTY_IDEAS: { re: RegExp; type: string; roles: string[] }[] = [
  { re: /orthop|sports med|joint|trauma/i, type: "Surgeons", roles: ["Orthopedic surgeon"] },
  { re: /spine/i, type: "Surgeons", roles: ["Spine surgeon"] },
  { re: /orthop|sports med/i, type: "Physicians", roles: ["Sports medicine physician"] },
  { re: /cardi/i, type: "Physicians", roles: ["Cardiologist"] },
  { re: /cardi/i, type: "Surgeons", roles: ["Cardiothoracic surgeon"] },
  { re: /neuro/i, type: "Physicians", roles: ["Neurologist"] },
  { re: /neuro/i, type: "Surgeons", roles: ["Neurosurgeon"] },
  { re: /oncolog|cancer/i, type: "Physicians", roles: ["Oncologist"] },
  { re: /emergency|\bed\b|\ber\b/i, type: "Physicians", roles: ["Emergency medicine physician"] },
  { re: /anesth/i, type: "Physicians", roles: ["Anesthesiologist"] },
];
export function quickRoles(hires: string[], postedTitles: string[] = []): string[] {
  const text = postedTitles.join(" | ");
  const tailored = SPECIALTY_IDEAS.filter((i) => hires.includes(i.type) && i.re.test(text)).flatMap((i) => i.roles);
  const picked = hires.flatMap((h) => QUICK_BY_TYPE[h] ?? []);
  const fallback = ["Physician", "Surgeon", "CRNA", "Nurse practitioner", "Physician assistant", "Registered nurse"];
  return Array.from(new Set([...tailored, ...(picked.length ? picked : fallback)])).slice(0, 8);
}

/** Does an open role belong to something they said they hire? Unknown answers never hide a role. */
type PostedRole = { title: string; family: "physician" | "advanced_practice" | "nursing" };
const CRNA_RE = /\bcrna\b|nurse anesthetist/i;
const NURSE_LEAD_RE = /\b(manager|director|supervisor|chief|leader|administrator|cno|vp|vice president)\b/i;
const HIRE_MATCH: Record<string, (j: PostedRole) => boolean> = {
  Physicians: (j) => j.family === "physician",
  Surgeons: (j) => j.family === "physician" && /surg/i.test(j.title),
  "Advanced practice (NP/PA)": (j) => j.family === "advanced_practice" && !CRNA_RE.test(j.title),
  Nurses: (j) => j.family === "nursing" && !NURSE_LEAD_RE.test(j.title),
  "Nurse leaders": (j) => j.family === "nursing" && NURSE_LEAD_RE.test(j.title),
  CRNAs: (j) => CRNA_RE.test(j.title),
  "Allied health": () => false,
};
export function jobsForHires<T extends PostedRole>(jobs: T[], hires: string[]): T[] {
  if (!hires.length) return jobs;
  return jobs.filter((j) => hires.some((h) => HIRE_MATCH[h]?.(j)));
}

/** "physician or surgeon", for the line that says none of those are posted. */
export function hiresPhrase(hires: string[]): string {
  const words = hires.map((h) => (h === "Advanced practice (NP/PA)" ? "NP or PA" : h === "CRNAs" ? "CRNA" : h === "Allied health" ? "allied health" : h.toLowerCase().replace(/s$/, "")));
  return words.length > 1 ? `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}` : words[0] ?? "";
}

const STATE_CODES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};
/** "Stamford" + "Connecticut" reads as "Stamford, CT" so it fits on a role card. */
export function shortPlace(city: string | null, state: string | null): string {
  const st = state ? STATE_CODES[state.trim().toLowerCase()] ?? state.trim() : "";
  return [city?.trim(), st].filter(Boolean).join(", ");
}

/** At most this many projects are created from the roles picked during signup. */
export const MAX_STAGED_PROJECTS = 3;
