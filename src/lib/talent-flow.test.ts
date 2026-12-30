import { describe, expect, it } from "vitest";
import { type FlowData, type FlowPerson, fmtTenure, fromTraining, inBucket, kindMix, peopleAt, periodLabel, pipelineRows, places, sliceFlow, stageMix, staffByState, tenureSpread, timeline, trainingStage, withRest, yearsOf } from "./talent-flow";

const person = (o: Partial<FlowPerson>): FlowPerson => ({
  name: "A", linkedin_profile_url: null, profile_picture_url: null, current_title: null, current_company: null, current_company_start_date: null,
  previous_company: null, previous_title: null, previous_end_date: null, role_group: "physician", specialty: null, place_kind: null, tenure_months: null, ...o,
});
const zero = { internal_move: 0, side_role: 0, non_employee: 0, duplicate: 0, no_target_entry: 0, other_role: 0 };
const data = (hires: FlowPerson[], departures: FlowPerson[]): FlowData => ({
  window_months: 60, since: "2021-12-30", hires, departures, hires_returned: hires.length, departures_returned: departures.length,
  hire_total_matched: hires.length, departure_total_matched: departures.length, excluded: { hires: zero, departures: zero }, pulled_at: "2026-12-30T10:00:00Z",
});

describe("talent flow", () => {
  it("keeps residents and fellows who moved on apart from staff who left, in the same time range", () => {
    const d = { ...data([], [person({ name: "Staff", previous_end_date: "2026-07-01" })]), alumni: [person({ name: "Fellow", previous_end_date: "2026-08-01" }), person({ name: "Old fellow", previous_end_date: "2022-06-01" })] };
    expect(sliceFlow(d, 6).departures.map((p) => p.name)).toEqual(["Staff"]);
    expect(sliceFlow(d, 6).alumni.map((p) => p.name)).toEqual(["Fellow"]);
    expect(sliceFlow(d, 60).alumni).toHaveLength(2);
    // A report read before the list existed has none.
    expect(sliceFlow(data([], []), 60).alumni).toEqual([]);
  });

  it("counts a time range back from the day the report was pulled, not today", () => {
    const d = data(
      [person({ current_company_start_date: "2026-08-01" }), person({ current_company_start_date: "2026-01-01" }), person({ current_company_start_date: "2023-02-01" })],
      [person({ previous_end_date: "2026-07-01" }), person({ previous_end_date: "2022-01-01" })],
    );
    expect(sliceFlow(d, 6).hires).toHaveLength(1);
    expect(sliceFlow(d, 6).departures).toHaveLength(1);
    expect(sliceFlow(d, 12).hires).toHaveLength(2);
    expect(sliceFlow(d, 60).hires).toHaveLength(3);
    expect(sliceFlow(d, 60).departures).toHaveLength(2);
  });

  it("groups feeders by place, ignoring case and punctuation, and names a place by what most people were there for", () => {
    const list = [
      person({ previous_company: "Rothman Orthopaedics", place_kind: "employer" }),
      person({ previous_company: "rothman orthopaedics.", place_kind: "employer" }),
      person({ previous_company: "UCLA Health", place_kind: "training" }),
      person({ previous_company: null }),
    ];
    const all = places(list, "from");
    expect(all.map((n) => [n.name, n.count, n.kind])).toEqual([["Rothman Orthopaedics", 2, "employer"], ["UCLA Health", 1, "training"]]);
    expect(places(list, "from", ["training"]).map((n) => n.name)).toEqual(["UCLA Health"]);
    expect(kindMix(list, "from").map((k) => [k.key, k.count])).toEqual([["employer", 2], ["training", 1], ["unlisted", 1]]);
  });

  it("rolls everything past the limit into one row so the chart adds up", () => {
    const list = ["A", "A", "B", "C", "D"].map((c) => person({ previous_company: c }));
    const rows = withRest(places(list, "from"), 3, "from");
    expect(rows.map((n) => [n.name, n.count])).toEqual([["A", 2], ["B", 1], ["2 smaller feeders", 2]]);
    expect(rows.reduce((n, x) => n + x.count, 0)).toBe(5);
  });

  it("charts by month up to a year and by quarter beyond, with every period present", () => {
    const d = data([person({ current_company_start_date: "2026-12-01" }), person({ current_company_start_date: "2026-10-01" })], [person({ previous_end_date: "2026-11-01" })]);
    const year = timeline(d, 12);
    expect(year).toHaveLength(12);
    expect(year[11]).toMatchObject({ label: "Dec '26", joined: 1, left: 0, net: 1 });
    expect(year[10]).toMatchObject({ label: "Nov '26", joined: 0, left: 1, net: -1 });
    const five = timeline(d, 60);
    expect(five[five.length - 1]).toMatchObject({ label: "Q4 '26", joined: 2, left: 1, net: 1 });
    expect(five[0].label).toBe("Q1 '22");
  });

  it("spreads tenure into bands and leaves out people with no start on record", () => {
    const t = tenureSpread([person({ tenure_months: 8 }), person({ tenure_months: 30 }), person({ tenure_months: 130 }), person({})]);
    expect(t.rows.map((r) => r.count)).toEqual([1, 0, 1, 0, 0, 1]);
    expect([t.known, t.unknown.length, t.median]).toEqual([3, 1, 30]);
    expect([fmtTenure(30), fmtTenure(8), fmtTenure(36), fmtTenure(null)]).toEqual(["2 yr 6 mo", "8 mo", "3 yr", "–"]);
  });

  it("counts people kept on after training here as joined, holds title changes apart, and every joiner lands in exactly one pipeline row", () => {
    const hires = [
      person({ name: "Outside", previous_company: "Rothman Orthopaedics", place_kind: "employer", move: "external", current_company_start_date: "2025-03-01" }),
      person({ name: "Fellow", previous_company: "Rush", previous_title: "Sports Medicine Fellow", place_kind: "training", move: "external", current_company_start_date: "2024-09-01" }),
      person({ name: "Stayed", previous_company: "HSS", previous_title: "Clinical Fellow Spine Surgery", place_kind: "training", move: "homegrown", current_company_start_date: "2025-08-01" }),
      person({ name: "Retitled", previous_company: "HSS", place_kind: "employer", move: "internal", current_company_start_date: "2025-08-01" }),
      person({ name: "Bank", previous_company: "Goldman Sachs", place_kind: "other", current_company_start_date: "2023-01-01" }),
      person({ name: "Blank", current_company_start_date: "2022-06-01" }),
    ];
    const slice = sliceFlow(data(hires, []), 60);
    expect(slice.hires.map((p) => p.name)).toEqual(["Outside", "Fellow", "Stayed", "Bank", "Blank"]);
    expect(slice.internal.map((p) => p.name)).toEqual(["Retitled"]);
    const rows = pipelineRows(slice.hires, "from", 8);
    expect(rows.map((n) => [n.special ?? "place", n.count])).toEqual([["home", 1], ["place", 1], ["place", 1], ["other", 1], ["unlisted", 1]]);
    expect(rows.reduce((n, x) => n + x.count, 0)).toBe(slice.hires.length);
    expect(rows.flatMap((n) => peopleAt(slice.hires, "from", n).map((p) => p.name)).sort()).toEqual(["Bank", "Blank", "Fellow", "Outside", "Stayed"]);
    expect(kindMix(slice.hires, "from").map((k) => [k.key, k.count])).toEqual([["employer", 1], ["training", 2], ["other", 1], ["unlisted", 1]]);
    expect(fromTraining(slice.hires).map((p) => p.name)).toEqual(["Fellow", "Stayed"]);
    expect(stageMix(fromTraining(slice.hires))).toBe("2 fellowship");
    expect(trainingStage("Orthopaedic Surgery Resident")).toBe("Residency");
  });

  it("slices by calendar year and charts several years one bar a year", () => {
    const d = data(
      [person({ current_company_start_date: "2024-02-01" }), person({ current_company_start_date: "2024-11-01" }), person({ current_company_start_date: "2025-01-01" }), person({ current_company_start_date: "2022-05-01" })],
      [person({ previous_end_date: "2024-06-01" })],
    );
    expect(yearsOf(d)).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(sliceFlow(d, { kind: "years", from: 2024, to: 2024 }).hires).toHaveLength(2);
    expect(sliceFlow(d, { kind: "years", from: 2024, to: 2025 }).hires).toHaveLength(3);
    const byYear = timeline(d, { kind: "years", from: 2022, to: 2026 });
    expect(byYear.map((b) => [b.label, b.joined, b.left])).toEqual([["2022", 1, 0], ["2023", 0, 0], ["2024", 2, 1], ["2025", 1, 0], ["2026", 0, 0]]);
    expect(inBucket(d.hires, (p) => p.current_company_start_date, byYear[2])).toHaveLength(2);
    expect(timeline(d, { kind: "years", from: 2024, to: 2024 })).toHaveLength(12);
    expect(periodLabel({ kind: "years", from: 2024, to: 2025 })).toBe("2024 to 2025");
  });

  it("shows each state once", () => {
    const rows = staffByState({ "United States": 5000, "New York, United States": 2900, "New York, NY": 2649, "White Plains, NY": 40, "West Palm Beach, FL": 4, "Stamford, CT": 30, "Hartford, CT": 5, India: 9 });
    expect(rows).toEqual([{ place: "New York", count: 2900 }, { place: "Connecticut", count: 35 }, { place: "Florida", count: 4 }]);
  });
});
