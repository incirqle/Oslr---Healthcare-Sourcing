import { describe, expect, it } from "vitest";
import { normalizeProfileText } from "./profile-text";
import { toDossier } from "./candidate-export-adapter";

describe("profile text normalization", () => {
  it("preserves each orthopedic specialization on its own line", () => {
    expect(normalizeProfileText("Orthopedic trauma<br>Sports medicine<BR />Joint replacement<br/>Spine"))
      .toBe("Orthopedic trauma\nSports medicine\nJoint replacement\nSpine");
  });
  it("decodes escaped formatting and common entities", () => {
    expect(normalizeProfileText("Research &amp; education&lt;br&gt;Patient&#39;s care&nbsp;&amp; recovery"))
      .toBe("Research & education\nPatient's care & recovery");
    expect(normalizeProfileText("First&amp;lt;br&amp;gt;Second")).toBe("First\nSecond");
  });
  it("keeps paragraph and list boundaries while removing formatting", () => {
    expect(normalizeProfileText("<p>Clinical <strong>experience</strong></p><ul><li>Trauma</li><li>Sports</li></ul>"))
      .toBe("Clinical experience\n\nTrauma\n\nSports");
  });
  it("drops active content rather than exposing it as profile information", () => {
    expect(normalizeProfileText('Care<script>alert(1)</script><style>body{}</style><img src=x onerror="alert(1)"><br>Research'))
      .toBe("Care\nResearch");
  });
  it("preserves ordinary clinical text, inequalities and existing newlines", () => {
    expect(normalizeProfileText("Experience < 5 years\nTraining > 2 years"))
      .toBe("Experience < 5 years\nTraining > 2 years");
    expect(normalizeProfileText(null)).toBe("");
  });
  it("normalizes saved profile, experience and education text for PDF export", () => {
    const dossier = toDossier({ full_name: "Graylan Byrd", raw_data: {
      summary: "Orthopedics<br>Sports medicine",
      experience_history: [{ title: "Clinician", company_name: "Novant Health", summary: "Care<br>Research" }],
      education: [{ school_name: "University", description: "Training<br>Clinical practice" }],
    } });
    expect(dossier.summary).toBe("Orthopedics\nSports medicine");
    expect(dossier.experience[0].summary).toBe("Care\nResearch");
    expect(dossier.education[0].summary).toBe("Training\nClinical practice");
  });
});