import { describe, expect, it } from "vitest";
import { type FlowData, type FlowPerson, fmtTenure, kindMix, places, sliceFlow, staffByState, tenureSpread, timeline, withRest } from "./talent-flow";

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
    expect(rows.map((n) => [n.name, n.count])).toEqual([["A", 2], ["B", 1], ["2 more places", 2]]);
    expect(rows.reduce((n, x) => n + x.count, 0)).toBe(5);
  });

  it("charts by month up to a year and by quarter beyond, with every period present", () => {
    const d = data([person({ current_company_start_date: "2026-12-01" }), person({ current_company_start_date: "2026-10-01" })], [person({ previous_end_date: "2026-11-01" })]);
    const year = timeline(d, 12);
    expect(year).toHaveLength(12);
    expect(year[11]).toEqual({ label: "Dec '26", joined: 1, left: 0, net: 1 });
    expect(year[10]).toEqual({ label: "Nov '26", joined: 0, left: 1, net: -1 });
    const five = timeline(d, 60);
    expect(five[five.length - 1]).toEqual({ label: "Q4 '26", joined: 2, left: 1, net: 1 });
    expect(five[0].label).toBe("Q1 '22");
  });

  it("spreads tenure into bands and leaves out people with no start on record", () => {
    const t = tenureSpread([person({ tenure_months: 8 }), person({ tenure_months: 30 }), person({ tenure_months: 130 }), person({})]);
    expect(t.rows.map((r) => r.count)).toEqual([1, 0, 1, 0, 0, 1]);
    expect([t.known, t.unknown, t.median]).toEqual([3, 1, 30]);
    expect([fmtTenure(30), fmtTenure(8), fmtTenure(36), fmtTenure(null)]).toEqual(["2 yr 6 mo", "8 mo", "3 yr", "–"]);
  });

  it("shows each state once", () => {
    const rows = staffByState({ "United States": 5000, "New York, United States": 2900, "New York, NY": 2649, "White Plains, NY": 40, "West Palm Beach, FL": 4, "Stamford, CT": 30, "Hartford, CT": 5, India: 9 });
    expect(rows).toEqual([{ place: "New York", count: 2900 }, { place: "Connecticut", count: 35 }, { place: "Florida", count: 4 }]);
  });
});
