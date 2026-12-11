import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { classifyTitle, fullState, pickClinicalJobs, previewName, previewQuery } from "./clinical-jobs.ts";

Deno.test("doctor, advanced practice and nursing titles are kept", () => {
  assertEquals(classifyTitle("Orthopaedic Surgeon - Hand"), "physician");
  assertEquals(classifyTitle("Hospitalist Physician (Nocturnist)"), "physician");
  assertEquals(classifyTitle("Interventional Cardiologist"), "physician");
  assertEquals(classifyTitle("Physician Assistant - Orthopedics"), "advanced_practice");
  assertEquals(classifyTitle("CRNA - Per Diem"), "advanced_practice");
  assertEquals(classifyTitle("Registered Nurse - ICU Nights"), "nursing");
  assertEquals(classifyTitle("RN Charge Nurse, PACU"), "nursing");
});

Deno.test("non-clinical and support roles are dropped", () => {
  for (const t of ["Nurse Recruiter", "Physician Scheduler", "Certified Nursing Assistant", "Medical Assistant",
    "Radiologic Technologist", "Patient Access Representative", "Software Engineer", "Audiologist", "Pharmacist", "Physician Practice Manager"]) {
    assertEquals(classifyTitle(t), null, t);
  }
});

Deno.test("pick keeps one per title, doctors first, variety across families", () => {
  const jobs = ["Registered Nurse - ICU (Nights)", "Registered Nurse - ICU (Days)", "Registered Nurse - Med Surg", "RN - Oncology",
    "Physician Assistant - Ortho", "Orthopedic Surgeon", "Front Desk Receptionist"].map((title) => ({ title }));
  const out = pickClinicalJobs(jobs, 4);
  assertEquals(out.map((j) => j.family), ["physician", "advanced_practice", "nursing", "nursing"]);
  assertEquals(out[0].title, "Orthopedic Surgeon");
  assertEquals(out.filter((j) => j.title.startsWith("Registered Nurse - ICU")).length, 1);
});

Deno.test("no clinical jobs gives an empty list (the ask-a-role fallback)", () => {
  assertEquals(pickClinicalJobs([{ title: "Billing Specialist" }, { title: "Nurse Recruiter" }]), []);
});

Deno.test("preview query maps roles to profile title words", () => {
  assertEquals(previewQuery("Physician Assistant - Orthopedics"), { phrase: "physician assistant", specialty: "ortho" });
  assertEquals(previewQuery("Physician - Hand Surgeon"), { phrase: "surgeon", specialty: "hand" });
  assertEquals(previewQuery("CRNA"), { phrase: "crna", specialty: null });
  assertEquals(previewQuery("Registered Nurse - ICU"), { phrase: "nurse", specialty: "icu" });
  assertEquals(previewQuery("Interventional Cardiologist in Denver"), { phrase: "cardiologist", specialty: null });
});

Deno.test("preview names show first name and last initial only", () => {
  assertEquals(previewName("Stacy Niederman"), "Stacy N.");
  assertEquals(previewName("Dr. Allison Morgan, MD"), "Allison M.");
});

Deno.test("states resolve from abbreviations and full names", () => {
  assertEquals(fullState("Richmond, VA"), "Virginia");
  assertEquals(fullState("colorado"), "Colorado");
  assertEquals(fullState("Ontario"), null);
});
