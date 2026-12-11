import { supabase } from "@/integrations/supabase/client";

export type RoleFamily = "physician" | "advanced_practice" | "nursing";
export interface DiscoveredCompany { id: number; name: string; domain: string | null; logo: string | null }
export interface DiscoveredJob { title: string; city: string | null; state: string | null; url: string | null; posted: string | null; family: RoleFamily }
export interface PreviewPerson { name: string; photo: string | null; title: string; workplace: string | null; workplace_logo: string | null; city: string | null; state: string | null; years: number | null }
export interface DiscoveryDebug { cache: boolean; ms: number; provider_records: number; [k: string]: unknown }

async function call<T>(body: Record<string, unknown>): Promise<T & { debug?: DiscoveryDebug }> {
  const { data, error } = await supabase.functions.invoke("onboarding-discovery", { body });
  if (error) {
    const res = (error as { context?: Response }).context;
    let msg: string | undefined;
    try { msg = res ? (await res.clone().json())?.error : undefined; } catch { /* not json */ }
    throw new Error(msg || "That didn't go through. Try again.");
  }
  return data;
}

export const findClinicalJobs = (company: string) =>
  call<{ company: DiscoveredCompany | null; jobs: DiscoveredJob[] }>({ action: "jobs", company });

export const previewClinicians = (role: string, location: string | null, excludeCompanyId: number | null) =>
  call<{ people: PreviewPerson[] }>({ action: "preview", role, location, exclude_company_id: excludeCompanyId });

/** Per-account flag: the onboarding is shown once, before plans. */
export const onboardingDoneKey = (uid: string) => `oslr_onboarding_done:${uid}`;
/** The role picked during onboarding, used to prefill the first Agent. */
export const ONBOARDING_BRIEF_KEY = "oslr_onboarding_brief";

export const FAMILY_LABEL: Record<RoleFamily, string> = {
  physician: "Physician",
  advanced_practice: "Advanced practice",
  nursing: "Nursing",
};
