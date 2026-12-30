import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { fitsSpec, flowFilters, flowSpecialty, parseSpec, placeKind, searchPhrases, shapeFlow, specKey, specLabel, spellings } from "./flow-report.ts";
import { classifyAll } from "./talent-flow.ts";
import { buildMatcher } from "./matching.ts";

Deno.test("parseSpec: titles win over group, cleaned, deduped, capped, sorted", () => {
  assertEquals(parseSpec({ group: "doctors" }), { group: "doctors", titles: [] });
  assertEquals(parseSpec({ group: "nope" }), null);
  assertEquals(parseSpec({ titles: [" Spine PA ", "spine pa", "x", "OR Nurse"] }), { group: null, titles: ["or nurse", "spine pa"] });
  assertEquals(parseSpec({ titles: Array.from({ length: 20 }, (_, i) => `title ${i}`) })!.titles.length, 8);
  assertEquals(specKey({ group: null, titles: ["or nurse", "spine pa"] }), "t:or nurse|spine pa");
  assertEquals(specLabel({ group: null, titles: ["or nurse"] }), "Or Nurse");
  assertEquals(specLabel({ group: "nurses", titles: [] }), "Nurses");
});

Deno.test("fitsSpec: the classifier has the last word for a group; typed titles are substring matches", () => {
  const docs = { group: "doctors" as const, titles: [] };
  assertEquals(fitsSpec("Orthopaedic Surgeon", docs), true);
  assertEquals(fitsSpec("Physician Assistant", docs), false);
  assertEquals(fitsSpec("Doctor of Physical Therapy", docs), false);
  assertEquals(fitsSpec("Physician Contact Center Rep", docs), false);
  assertEquals(fitsSpec("Senior Vice President Physician Services", docs), false);
  assertEquals(fitsSpec("Surgeon in chief and medical director", docs), true);
  assertEquals(fitsSpec("Senior OR Nurse, Spine", { group: null, titles: ["or nurse"] }), true);
  assertEquals(fitsSpec("Registered Nurse", { group: null, titles: ["or nurse"] }), false);
});

Deno.test("placeKind: training, healthcare employer, and noise", () => {
  assertEquals(placeKind("NYU Langone Health", "Orthopaedic Surgery Resident"), "training");
  assertEquals(placeKind("Mount Sinai Health System", "Registered Nurse"), "employer");
  assertEquals(placeKind("Rothman Orthopaedics", "Assistant Professor"), "employer");
  assertEquals(placeKind("Sigma Chi Fraternity", "Treasurer"), "other");
  assertEquals(placeKind("Equinox", "Front Desk"), "other");
  assertEquals(placeKind("Goldman Sachs", "Analyst"), "other");
  assertEquals(placeKind(null, "Surgeon"), null);
});

Deno.test("flowFilters: title conditions sit in the same arm as the company and the date", () => {
  const m = buildMatcher([1, 2], "Hospital for Special Surgery", "NY");
  const f = flowFilters(m, "2021-01-01", { group: null, titles: ["spine pa"] });
  const first = f.hires.op === "or" ? f.hires.conditions[0] : f.hires;
  const fields = first.conditions.map((c: { field?: string }) => c.field ?? "or");
  assertEquals(fields, ["experience.employment_details.current.company_id", "experience.employment_details.current.start_date", "or"]);
  // Left: a past job here that ended in the window. Nothing about the job they hold now, so an old affiliation hides nobody.
  const left = f.departures.op === "or" ? f.departures.conditions[0] : f.departures;
  assertEquals(left.conditions.map((c: { field?: string }) => c.field ?? "or"), ["experience.employment_details.past.company_id", "experience.employment_details.past.end_date", "or"]);
  assertEquals(JSON.stringify(f.departures).includes("not_in"), false);
});

Deno.test("flowFilters: the doctors exclusions apply to the job held now, never to a whole work history", () => {
  const m = buildMatcher([1], "Hospital for Special Surgery", "NY");
  const f = flowFilters(m, "2021-01-01", { group: "doctors", titles: [] });
  assertEquals(JSON.stringify(f.hires).includes('"(!)"'), true);
  assertEquals(JSON.stringify(f.departures).includes('"(!)"'), false);
  assertEquals(fitsSpec("Senior Director, Community and Physician Engagement", { group: "doctors", titles: [] }), false);
  assertEquals(fitsSpec("Physician Extender", { group: "doctors", titles: [] }), false);
  assertEquals(fitsSpec("Assistant Attending Anesthesiologist", { group: "doctors", titles: [] }), true);
});

Deno.test("shapeFlow: drops roles outside the choice and measures tenure for people who left", () => {
  // deno-lint-ignore no-explicit-any
  const p = (o: Record<string, unknown>) => ({ name: "A", role_group: "physician", specialty: null, ...o }) as any;
  const left = shapeFlow([
    p({ previous_title: "Orthopaedic Surgeon", previous_end_date: "2024-07-01", stint_start_date: "2021-07-01", current_company: "Mass General", current_title: "Sports Medicine Fellow" }),
    p({ previous_title: "Patient Coordinator", previous_end_date: "2024-07-01" }),
  ], "departures", { group: "doctors", titles: [] });
  assertEquals(left.other_role, 1);
  assertEquals(left.people[0].tenure_months, 36);
  assertEquals(left.people[0].place_kind, "training");
});

Deno.test("typed titles: both spellings and the whole title family are searched, and only people who hold the job count", () => {
  const ortho = { group: null, titles: ["orthopedic surgeon"] };
  assertEquals(spellings("pediatric orthopedic nurse").sort(), ["paediatric orthopaedic nurse", "paediatric orthopedic nurse", "pediatric orthopaedic nurse", "pediatric orthopedic nurse"]);
  assertEquals(searchPhrases(ortho).includes("orthopaedic"), true);
  assertEquals(searchPhrases(ortho).includes("spinal surgeon"), true);
  assertEquals(searchPhrases({ group: null, titles: ["or nurse"] }), ["or nurse"]);
  // Titles the first HSS report missed (2026-12-30).
  for (const t of ["Orthopaedic Surgeon", "Associate Attending Orthopaedic Surgeon", "Hand and Upper Extremity Surgeon", "Spinal Surgeon", "Sports Medicine and Shoulder Surgeon", "Adult reconstruction surgeon", "Professor of Clinical Orthopaedic Surgery", "Attending Orthopedic Surgery"]) {
    assertEquals(fitsSpec(t, ortho), true, t);
  }
  for (const t of ["Orthopaedic Surgery Resident", "Orthopaedic Surgery Fellow, Foot and Ankle", "Orthopedic Physician Assistant", "Orthopaedic Surgery Coordinator", "Primary Sports Medicine Physician", "Orthopedic Nurse"]) {
    assertEquals(fitsSpec(t, ortho), false, t);
  }
  assertEquals(fitsSpec("Paediatric Nurse", { group: null, titles: ["pediatric nurse"] }), true);
});

Deno.test("doctors: academic rank is not an assistant job", () => {
  const docs = { group: "doctors" as const, titles: [] };
  assertEquals(fitsSpec("Assistant Attending Anesthesiologist", docs), true);
  assertEquals(fitsSpec("Associate Attending Orthopaedic Surgeon", docs), true);
  assertEquals(fitsSpec("Medical Assistant", docs), false);
  assertEquals(fitsSpec("Research Assistant, Orthopaedic Surgery", docs), false);
  const f = flowFilters(buildMatcher([1], "Hospital for Special Surgery", "NY"), "2021-01-01", docs);
  const first = f.hires.op === "or" ? f.hires.conditions[0] : f.hires;
  const nots = first.conditions.filter((c: { type?: string }) => c.type === "(!)").map((c: { value: string }) => c.value);
  assertEquals(nots.includes("assistant") || nots.includes("associate"), false);
  assertEquals(nots.includes("physician assistant"), true);
});

Deno.test("flowSpecialty: subspecialty titles file under their specialty", () => {
  assertEquals(flowSpecialty("Spinal Surgeon").specialty, "Orthopaedics");
  assertEquals(flowSpecialty("Hand and Upper Extremity Surgeon"), { specialty: "Orthopaedics", subspecialty: "Hand & Upper Extremity" });
  assertEquals(flowSpecialty("Professor of Orthopedic Surgery").specialty, "Orthopaedics");
  assertEquals(flowSpecialty("Primary Sports Medicine Physician").specialty, "Sports medicine");
});

// deno-lint-ignore no-explicit-any
const row = (current: any[], past: any[]) => ({ crustdata_person_id: Math.random(), basic_profile: { name: "A" }, experience: { employment_details: { current, past } } });
const HSS = new Set([1]);

Deno.test("flow mode: a fellow who stays on is homegrown, a re-title is internal, an outside hire is external; the company panel still drops the first two", () => {
  const stayed = row(
    [{ company_id: 1, name: "HSS", title: "Attending Spine Surgeon", start_date: "2025-08-01", is_default: true }],
    [{ company_id: 1, name: "HSS", title: "Clinical Fellow Spine Surgery", start_date: "2024-08-01", end_date: "2025-07-31" }, { company_id: 2, name: "Elsewhere", title: "Resident", start_date: "2019-07-01", end_date: "2024-06-30" }],
  );
  const retitled = row(
    [{ company_id: 1, name: "HSS", title: "Associate Professor of Orthopaedic Surgery", start_date: "2023-08-01", is_default: true }],
    [{ company_id: 1, name: "HSS", title: "Assistant Professor Orthopaedic Surgery", start_date: "2016-08-01", end_date: "2023-08-01" }],
  );
  const outside = row(
    [{ company_id: 1, name: "HSS", title: "Orthopaedic Surgeon", start_date: "2024-09-01", is_default: true }],
    [{ company_id: 3, name: "Maimonides", title: "Orthopaedic Surgeon", start_date: "2015-01-01", end_date: "2021-01-01" }],
  );
  const flow = classifyAll([stayed, retitled, outside], HSS, "2021-12-30", "hires", { flow: true });
  assertEquals(flow.people.map((p) => [p.move, p.previous_company, p.previous_title]), [
    ["homegrown", "HSS", "Clinical Fellow Spine Surgery"],
    ["external", "Maimonides", "Orthopaedic Surgeon"], // found across a gap of more than two years
    ["internal", "HSS", "Assistant Professor Orthopaedic Surgery"],
  ]);
  const panel = classifyAll([stayed, retitled, outside], HSS, "2021-12-30", "hires");
  assertEquals(panel.excluded.internal_move, 2);
  assertEquals(panel.people.map((p) => [p.move, p.previous_company]), [[undefined, null]]);
  const shaped = shapeFlow(flow.people, "hires", { group: null, titles: ["orthopedic surgeon"] });
  assertEquals(shaped.moves, { external: 1, homegrown: 1, internal: 1 });
  assertEquals(shaped.people.find((p) => p.move === "homegrown")!.place_kind, "training");
});
