import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { buildFlowReport, shapeAlumni, unverified } from "./flow-build.ts";
import { buildDirectory } from "./directory.ts";
import { buildMatcher } from "./matching.ts";
import { checksDirectory } from "./flow-report.ts";

const HSS = 1;
const m = buildMatcher([HSS], "Hospital for Special Surgery", "NY");
const now = () => new Date("2026-12-30T12:00:00Z");
// deno-lint-ignore no-explicit-any
type Any = any;
const job = (title: string, company: number | string, start: string | null, end?: string | null, isDefault = false): Any => ({
  title, start_date: start, end_date: end ?? null, is_default: isDefault,
  ...(typeof company === "number" ? { crustdata_company_id: company, name: "Hospital for Special Surgery" } : { crustdata_company_id: 900 + company.length, name: company }),
});
let id = 0;
const person = (name: string, current: Any[], past: Any[], country = "United States"): Any => ({
  crustdata_person_id: ++id,
  basic_profile: { name, location: { country, state: "New York" } },
  experience: { employment_details: { current, past } },
  social_handles: { professional_network_identifier: { profile_url: `https://linkedin.com/in/${name.toLowerCase().replace(/\W+/g, "-")}` } },
});
const listedNames = ["lou-bridges", "kyle-kunze", "sabrina-strickland", ...Array.from({ length: 10 }, (_, i) => `doctor${"abcdefghij"[i]}-listed`)];
const directory = () => Promise.resolve(buildDirectory(listedNames.map((n) => `https://www.hss.edu/profiles/doctors/${n}`)));
const run = (hires: Any[], departures: Any[], dir = directory, spec: Any = { group: "doctors", titles: [] }) =>
  buildFlowReport(m, "hss.edu", spec, {
    fields: [], now, directory: dir,
    search: (body) => Promise.resolve(JSON.stringify(body).includes("end_date") ? { rows: departures, total: departures.length } : { rows: hires, total: hires.length }),
  });

Deno.test("unverified: a bare title or a profile abroad needs the directory to vouch for it", () => {
  assertEquals(unverified("joined", { title: "Doctor", country: "India" }, null), true);
  assertEquals(unverified("joined", { title: "Doctor", country: "United States" }, null), false);
  assertEquals(unverified("joined", { title: "Doctor", country: "United States" }, "not_listed"), true);
  assertEquals(unverified("joined", { title: "Anesthesiologist", country: "Egypt" }, "not_listed"), true);
  assertEquals(unverified("joined", { title: "Doctor", country: "India" }, "listed"), false);
  assertEquals(unverified("joined", { title: "Attending Orthopaedic Surgeon", country: "United States" }, "not_listed"), false);
  assertEquals(unverified("left", { title: "Urologist", country: "Iran", tenure_months: null }, null), true);
  assertEquals(unverified("left", { title: "Neurologist", country: "Greece", tenure_months: 48 }, null), false);
  assertEquals(unverified("left", { title: "Attending Physician", country: "United States", tenure_months: null }, null), false);
});

Deno.test("checksDirectory: doctors and advanced practice only", () => {
  assertEquals(checksDirectory({ group: "doctors", titles: [] }), true);
  assertEquals(checksDirectory({ group: "nurses", titles: [] }), false);
  assertEquals(checksDirectory({ group: null, titles: ["orthopedic surgeon"] }), true);
  assertEquals(checksDirectory({ group: null, titles: ["or nurse"] }), false);
});

Deno.test("left: a leaver the directory still lists did not leave; a recent one with a clinical job elsewhere did", async () => {
  const r = await run([], [
    // Stepped down as chair two years ago, names no new employer, still on the directory.
    person("Lou Bridges", [], [job("Physician in Chief", HSS, "2015-01-01", "2024-04-01")]),
    // Left two months ago for a clinical job; the directory has not caught up.
    person("Sabrina Strickland", [job("Orthopaedic Surgeon", "NYU Langone Health", "2026-10-01", null, true)], [job("Orthopaedic Surgeon", HSS, "2010-01-01", "2026-10-01")]),
    // Gone and not listed.
    person("William Schairer", [job("Orthopaedic Surgeon", "Kaiser Permanente", "2022-10-01", null, true)], [job("Assistant Attending Orthopaedic Surgeon", HSS, "2018-08-01", "2022-10-01")]),
    // A profile abroad with no start date here.
    person("Some Urologist", [job("Urologist", "Alborz University", "2025-04-01", null, true)], [job("Urologist", HSS, null, "2025-04-01")], "Iran"),
  ]);
  assertEquals(r.departures.map((p) => [p.name, p.listed]), [["Sabrina Strickland", true], ["William Schairer", false]]);
  assertEquals(r.excluded.departures.still_listed, 1);
  assertEquals(r.excluded.departures.unverified, 1);
  assertEquals(r.directory?.listed, listedNames.length);
});

Deno.test("left: an old affiliation still on the profile does not hide a move, and the new job is found without dates", async () => {
  const r = await run([], [
    person("Brett Toresdahl", [job("Associate Professor", "University of Utah Health", "2023-01-01", null, true), job("Consulting Physician", HSS, "2016-01-01")], [job("Assistant Attending Physician", HSS, "2016-08-01", "2023-01-01")]),
    person("Dale Lange", [job("President", "Lange Neurology, PC", null, null, true)], [job("Neurologist in Chief", HSS, "2010-01-01", "2022-10-01")]),
    // Promoted: still here, main job here.
    person("Still Here", [job("Attending Physician", HSS, "2024-01-01", null, true)], [job("Assistant Attending Physician", HSS, "2019-01-01", "2024-01-01")]),
  ]);
  assertEquals(r.departures.map((p) => [p.name, p.current_company]), [["Brett Toresdahl", "University of Utah Health"], ["Dale Lange", "Lange Neurology, PC"]]);
  assertEquals(r.excluded.departures.internal_move, 1);
});

Deno.test("left: the role they left is the one the report is about", async () => {
  const r = await run([], [
    person("Two Roles", [job("Orthopaedic Surgeon", "Kaiser Permanente", "2024-08-01", null, true)], [job("Clinical Instructor", HSS, "2019-01-01", "2024-07-15"), job("Orthopaedic Surgeon", HSS, "2019-01-01", "2024-07-01")]),
  ], directory, { group: null, titles: ["orthopedic surgeon"] });
  assertEquals(r.departures.map((p) => p.previous_title), ["Orthopaedic Surgeon"]);
});

Deno.test("alumni: fellows and residents who finished here and moved on are their own list, never staff who left", async () => {
  const r = await run([], [
    person("Caroline Park", [job("Orthopaedic Surgeon", "Rothman Orthopaedics", "2026-08-01", null, true)], [job("Orthopaedic Surgery Shoulder & Elbow Fellow", HSS, "2025-08-01", "2026-07-31")]),
    person("Pt Director", [job("Clinical Faculty", "Columbia University", "2026-10-01", null, true)], [job("Director, Orthopedic Physical Therapy Residency Program", HSS, "2015-01-01", "2026-10-01")]),
  ], directory, { group: null, titles: ["orthopedic surgeon"] });
  assertEquals(r.departures.length, 0);
  assertEquals(r.alumni.map((p) => [p.name, p.current_company, p.tenure_months]), [["Caroline Park", "Rothman Orthopaedics", 12]]);
  assertEquals(shapeAlumni([], { group: "doctors", titles: [] }), []);
});

Deno.test("joined: directory flags each joiner, drops bare-title profiles it does not list, and finds people who came and went", async () => {
  const r = await run([
    person("Kyle Kunze MD", [job("Attending Orthopaedic Surgeon", HSS, "2026-09-01", null, true)], [job("Fellow", "Rush", "2025-08-01", "2026-08-01")]),
    person("Nick Clark", [job("Minimally Invasive Spine Surgeon", HSS, "2024-05-01", null, true)], []),
    person("Barbie Roberts", [job("Medical Doctor", HSS, "2024-05-01", null, true)], []),
    // Still names the hospital, main job has been elsewhere since, not on the directory.
    person("Josef Jolissaint", [job("Orthopaedic Surgeon", HSS, "2024-07-01"), job("Orthopaedic Surgeon", "OrthoCarolina", "2025-08-01", null, true)], []),
  ], []);
  assertEquals(r.hires.map((p) => [p.name, p.listed]), [["Kyle Kunze MD", true], ["Nick Clark", false]]);
  assertEquals(r.excluded.hires.unverified, 1);
  assertEquals(r.departures.map((p) => [p.name, p.current_company, p.previous_end_date, p.left_by]), [["Josef Jolissaint", "OrthoCarolina", "2025-08-01", "directory"]]);
  assertEquals([r.directory?.joined_checked, r.directory?.joined_listed, r.directory?.found_left], [2, 1, 1]);
});

Deno.test("no directory: the report still builds, nothing is flagged, and a failed site read is not an error", async () => {
  const r = await run([person("Nick Clark", [job("Spine Surgeon", HSS, "2024-05-01", null, true)], [])], [], () => Promise.reject(new Error("blocked")));
  assertEquals(r.directory, null);
  assertEquals(r.hires.map((p) => p.listed), [undefined]);
});

Deno.test("a trainee whose title contains the typed words is in one list only", async () => {
  const resident = person("Im Resident", [job("Hospitalist", "Kaiser Permanente", "2025-07-01", null, true)], [job("Internal Medicine Resident", HSS, "2022-07-01", "2025-06-30")]);
  const r = await run([], [resident], directory, { group: null, titles: ["internal medicine"] });
  assertEquals([r.departures.length, r.alumni.length], [0, 1]);
  // A report about the training role itself lists them as left.
  const t = await run([], [resident], directory, { group: null, titles: ["internal medicine resident"] });
  assertEquals([t.departures.length, t.alumni.length], [1, 0]);
});
