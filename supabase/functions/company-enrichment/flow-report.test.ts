import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { fitsSpec, flowFilters, parseSpec, placeKind, shapeFlow, specKey, specLabel } from "./flow-report.ts";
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
  assertEquals(f.departures.conditions[1].type, "not_in");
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
