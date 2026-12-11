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
export function quickRoles(hires: string[]): string[] {
  const picked = hires.flatMap((h) => QUICK_BY_TYPE[h] ?? []);
  const fallback = ["Physician", "Surgeon", "CRNA", "Nurse practitioner", "Physician assistant", "Registered nurse"];
  return Array.from(new Set(picked.length ? picked : fallback)).slice(0, 8);
}

/** At most this many projects are created from the roles picked during signup. */
export const MAX_STAGED_PROJECTS = 3;
