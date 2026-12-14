import { describe, expect, it } from "vitest";
import { MAX_STAGED_PROJECTS, nextStep, prevStep, journeyProgress, quickRoles, jobsForHires, shortPlace } from "./signup-journey";

const known = { hasName: true, hasCompany: true, hasJobs: true };

describe("signup journey", () => {
  it("asks role, who they hire for, where they work, what they hire, then roles, before results and plans", () => {
    const order = ["hello"] as Parameters<typeof nextStep>[0][];
    while (order[order.length - 1] !== "plans") order.push(nextStep(order[order.length - 1], known));
    expect(order).toEqual(["hello", "role", "for", "org", "confirm", "hires", "jobs", "buildup", "reveal", "plans"]);
  });

  it("asks for a name only when none is known", () => {
    expect(nextStep("hello", { ...known, hasName: false })).toBe("name");
    expect(nextStep("hello", known)).toBe("role");
  });

  it("asks which role to fill first when no open roles are found", () => {
    expect(nextStep("hires", { ...known, hasJobs: false })).toBe("ask");
  });

  it("Back on the plans screen returns to the results", () => {
    expect(prevStep("plans", known)).toBe("reveal");
  });

  it("Back from the results skips the buildup and returns to the roles", () => {
    expect(prevStep("reveal", known)).toBe("jobs");
    expect(prevStep("reveal", { ...known, hasJobs: false })).toBe("ask");
  });

  it("plans are the last of six progress steps", () => {
    expect(journeyProgress("plans")).toBe(6);
  });

  it("creates at most three projects from picked roles", () => {
    expect(MAX_STAGED_PROJECTS).toBe(3);
  });

  it("suggests roles from what they typically hire", () => {
    expect(quickRoles(["CRNAs"])).toEqual(["CRNA"]);
  });

  const hss = [
    { title: "Physician Assistant - Trauma Service Line", family: "advanced_practice" as const },
    { title: "Clinical Nurse - Operating Room", family: "nursing" as const },
  ];

  it("shows no open roles when none match what they hire", () => {
    expect(jobsForHires(hss, ["Physicians", "Surgeons"])).toEqual([]);
  });

  it("shows only the open roles that match what they hire", () => {
    const jobs = [...hss, { title: "Physician - Hand Surgeon", family: "physician" as const }, { title: "CRNA", family: "advanced_practice" as const }];
    expect(jobsForHires(jobs, ["Surgeons"]).map((j) => j.title)).toEqual(["Physician - Hand Surgeon"]);
    expect(jobsForHires(jobs, ["Advanced practice (NP/PA)"]).map((j) => j.title)).toEqual(["Physician Assistant - Trauma Service Line"]);
    expect(jobsForHires(jobs, ["CRNAs"]).map((j) => j.title)).toEqual(["CRNA"]);
  });

  it("leads role ideas with the employer's own specialty", () => {
    expect(quickRoles(["Physicians", "Surgeons"], hss.map((j) => j.title))[0]).toBe("Orthopedic surgeon");
  });

  it("shortens states so the place fits on a role card", () => {
    expect(shortPlace("Stamford", "Connecticut")).toBe("Stamford, CT");
    expect(shortPlace("New York", "NY")).toBe("New York, NY");
  });
});
