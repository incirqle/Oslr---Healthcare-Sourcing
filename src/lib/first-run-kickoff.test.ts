import { describe, expect, it } from "vitest";
import { kickoffBrief } from "./first-run-kickoff";

describe("kickoffBrief", () => {
  it("joins the picked role and location", () => {
    expect(kickoffBrief("Hand Surgeon", "Virginia")).toBe("Hand Surgeon in Virginia");
  });
  it("pads very short roles so the Agent accepts them", () => {
    expect(kickoffBrief("CRNA", null)).toBe("CRNA clinicians");
  });
});
