/**
 * clinical-jobs.ts: decides which employer job posts are doctor or nursing
 * roles, and turns a role into the people filter for the two-person preview.
 * Pure, no I/O (clinical-jobs.test.ts).
 */

export type RoleFamily = "physician" | "advanced_practice" | "nursing";

const NON_CLINICAL = [
  "recruit", "scheduler", "scheduling", "billing", "coder", "coding", "receptionist", "front desk",
  "scribe", "student", "intern", "technician", "technologist", "tech ", "secretary", "liaison",
  "sales", "marketing", "analyst", "engineer", "software", "accountant", "clerk", "courier",
  "environmental", "food", "security officer", "pharmacy", "pharmacist", "dental", "veterinar",
  "medical assistant", "nursing assistant", "nurse aide", "patient care assistant", "cna",
  "unit secretary", "administrative", "coordinator", "volunteer", "research assistant",
];

const APP = [/\bphysician assistant\b/, /\bphysician associate\b/, /\bpa-c\b/, /\bnurse practitioner\b/, /\baprn\b/,
  /\bcrna\b/, /\bnurse anesthetist\b/, /\bnurse midwife\b/, /\bcnm\b/, /\bnp\b/, /\bfnp\b/];
const PHYSICIAN = [/\bphysicians?\b/, /\bsurgeon\b/, /\bhospitalist\b/, /\bintensivist\b/, /\battending\b/,
  /\bmd\b/, /\bm\.d\./, /\bdo\b/, /\bpediatrician\b/, /\binternist\b/, /\bneonatologist\b/,
  /\b\w+(ologist|iatrist)\b/, /\bmedical director\b/, /\bchief medical officer\b/];
const NURSING = [/\bregistered nurse\b/, /\brn\b/, /\bnurse\b/, /\bnursing\b/, /\blpn\b/, /\blvn\b/, /\bcnor\b/];

/** Non-doctor "-ologist" titles that the suffix rule would otherwise catch. */
const NOT_DOCTOR_OLOGIST = /\b(audiologist|technologist|phlebotomist|psychologist|cytologist|histologist|dosimetrist)\b/;

export function classifyTitle(raw: string): RoleFamily | null {
  const t = ` ${raw.toLowerCase().replace(/[()\[\],/|]+/g, " ").replace(/\s+/g, " ").trim()} `;
  if (APP.some((r) => r.test(t))) return "advanced_practice";
  if (NON_CLINICAL.some((w) => t.includes(w))) return null;
  if (NURSING.some((r) => r.test(t))) return "nursing";
  if (PHYSICIAN.some((r) => r.test(t)) && !NOT_DOCTOR_OLOGIST.test(t) && !/\bphysician (practice|services|relations|office)\b/.test(t)) return "physician";
  return null;
}

/** "Registered Nurse - ICU (Nights, PRN) #12345" -> "registered nurse - icu" for de-duplication. */
export function titleKey(raw: string): string {
  return raw.toLowerCase().replace(/\(.*?\)/g, " ").replace(/#?\b\d{3,}\b/g, " ")
    .replace(/\b(prn|per diem|full[- ]time|part[- ]time|nights?|days?|evenings?|weekends?|sign[- ]on bonus.*|\d+k)\b/g, " ")
    .replace(/[^a-z\- ]+/g, " ").replace(/\s+/g, " ").replace(/[\s-]+$/g, "").trim();
}

export interface JobInput { title: string; city?: string | null; state?: string | null; url?: string | null; posted?: string | null }
export interface ClinicalJob extends JobInput { family: RoleFamily }

const RANK: Record<RoleFamily, number> = { physician: 0, advanced_practice: 1, nursing: 2 };

/** Doctor and nursing roles only, one per distinct title, doctors first, at most `max`. */
export function pickClinicalJobs(jobs: JobInput[], max = 4): ClinicalJob[] {
  const seen = new Set<string>();
  const out: ClinicalJob[] = [];
  for (const j of jobs) {
    if (!j?.title) continue;
    const family = classifyTitle(j.title);
    if (!family) continue;
    const key = titleKey(j.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...j, title: j.title.trim(), family });
  }
  out.sort((a, b) => RANK[a.family] - RANK[b.family]);
  // Keep variety: never let one family take every slot when others exist.
  const picked: ClinicalJob[] = [];
  for (const fam of ["physician", "advanced_practice", "nursing"] as RoleFamily[]) {
    const first = out.find((j) => j.family === fam);
    if (first) picked.push(first);
  }
  for (const j of out) { if (picked.length >= max) break; if (!picked.includes(j)) picked.push(j); }
  return picked.slice(0, max).sort((a, b) => RANK[a.family] - RANK[b.family]);
}

/** Core title phrase people use on their own profile for each role. */
const CORE: { re: RegExp; phrase: string }[] = [
  { re: /\bcrna\b|nurse anesthetist/, phrase: "crna" },
  { re: /nurse practitioner|\baprn\b|\bfnp\b|\bnp\b/, phrase: "nurse practitioner" },
  { re: /physician assistant|physician associate|\bpa-c\b/, phrase: "physician assistant" },
  { re: /nurse midwife|\bcnm\b/, phrase: "midwife" },
  { re: /nurse manager|director of nursing|nursing director/, phrase: "nurse manager" },
  { re: /registered nurse|\brn\b|\bnurse\b/, phrase: "nurse" },
  { re: /hospitalist/, phrase: "hospitalist" },
  { re: /anesthesiolog/, phrase: "anesthesiologist" },
  { re: /surgeon/, phrase: "surgeon" },
];

const SPECIALTIES: { re: RegExp; word: string }[] = [
  { re: /ortho/, word: "ortho" }, { re: /cardi/, word: "cardi" }, { re: /emergency|\bed\b|\ber\b/, word: "emergency" },
  { re: /\bicu\b|intensive care|critical care/, word: "icu" }, { re: /\bpacu\b/, word: "pacu" },
  { re: /\bor\b|operating room|perioperative/, word: "operating room" }, { re: /labor|delivery|\bl&d\b/, word: "labor" },
  { re: /pediatric|peds/, word: "pediatric" }, { re: /psych|behavioral/, word: "psych" },
  { re: /oncolog/, word: "oncolog" }, { re: /neuro/, word: "neuro" }, { re: /urolog/, word: "urolog" },
  { re: /gastro/, word: "gastro" }, { re: /dermatolog/, word: "dermatolog" }, { re: /spine/, word: "spine" }, { re: /\bhand\b/, word: "hand" }, { re: /plastic/, word: "plastic" },
  { re: /thoracic/, word: "thoracic" }, { re: /trauma/, word: "trauma" }, { re: /hospitalist/, word: "hospitalist" },
  { re: /sports/, word: "sports" }, { re: /family medicine|primary care/, word: "family" },
  { re: /internal medicine/, word: "internal medicine" }, { re: /radiolog/, word: "radiolog" },
  { re: /obstetric|ob\/gyn|obgyn|gynecolog/, word: "ob" }, { re: /pulmon/, word: "pulmon" }, { re: /nephrolog/, word: "nephrolog" },
];

export interface PreviewQuery { phrase: string; specialty: string | null }

/** Role text (a job title or what the user typed) -> the title words a matching clinician would list. */
export function previewQuery(role: string): PreviewQuery {
  const t = ` ${role.toLowerCase()} `;
  const specialty = SPECIALTIES.find((s) => s.re.test(t))?.word ?? null;
  const core = CORE.find((c) => c.re.test(t));
  if (core) return { phrase: core.phrase, specialty };
  // A doctor named by specialty ("Interventional Cardiologist") is matched on that word itself.
  const ologist = t.match(/\b(\w+(?:ologist|iatrist|ician))\b/);
  if (ologist) return { phrase: ologist[1], specialty: null };
  if (/physician|doctor|\bmd\b|\bdo\b/.test(t)) return { phrase: "physician", specialty };
  const cleaned = role.trim().toLowerCase().replace(/[^a-z\- ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return { phrase: cleaned || "physician", specialty: null };
}

/** Shown name for a preview card: first name and last initial only. */
export function previewName(full: string): string {
  const parts = full.trim().split(/\s+/).filter((p) => !/^(dr\.?|md|do|rn|np|pa-c|crna|,)$/i.test(p.replace(/,$/, "")));
  if (!parts.length) return "Clinician";
  const first = parts[0].replace(/,$/, "");
  const last = parts.length > 1 ? `${parts[parts.length - 1].replace(/[,.]/g, "")[0]?.toUpperCase() ?? ""}.` : "";
  return `${first} ${last}`.trim();
}

const STATE_ABBR: Record<string, string> = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };

/** "VA", "virginia", "Richmond, VA" -> "Virginia"; unknown -> null. */
export function fullState(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  const tail = s.split(",").map((x) => x.trim()).filter(Boolean);
  for (const part of tail.reverse()) {
    const up = part.toUpperCase();
    if (STATE_ABBR[up]) return STATE_ABBR[up];
    const hit = Object.values(STATE_ABBR).find((n) => n.toLowerCase() === part.toLowerCase());
    if (hit) return hit;
  }
  return null;
}
