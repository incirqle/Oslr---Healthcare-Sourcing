import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCompany } from "@/hooks/useCompany";
import type { CompanyBase, GroupPreview, PullGroup } from "@/hooks/useCompanyBrief";
import type { FlowData } from "@/lib/talent-flow";

/** A role group, or the exact titles a user typed. */
export interface FlowSpec { group: PullGroup | null; titles: string[] }

export interface FlowReportSummary {
  id: string;
  facility_company_id: number;
  facility_key: string;
  facility_name: string;
  facility_logo_url: string | null;
  facility_domain: string | null;
  spec_key: string;
  role_group: string | null;
  titles: string[];
  label: string;
  hires_count: number;
  departures_count: number;
  created_at: string;
}

export interface FlowReport extends FlowReportSummary {
  window_months: number;
  facility: CompanyBase & { groups?: GroupPreview[] | null };
  data: FlowData;
}

const SUMMARY = "id, facility_company_id, facility_key, facility_name, facility_logo_url, facility_domain, spec_key, role_group, titles, label, hires_count, departures_count, created_at";

export const specKey = (s: FlowSpec) => (s.group ? `g:${s.group}` : `t:${[...s.titles].sort().join("|")}`);
/** A facility is its primary record id; the set of sibling pages can differ by how it was looked up. */
export const facilityKey = (companyId: number) => String(companyId);

/** Every report this workspace has pulled, newest first. The report contents stay on the server until one is opened. */
export function useFlowReports() {
  const { companyId } = useCompany();
  return useQuery({
    queryKey: ["talent_flow_reports", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("talent_flow_reports").select(SUMMARY).eq("company_id", companyId!).order("created_at", { ascending: false }).order("id");
      if (error) throw error;
      return (data ?? []) as FlowReportSummary[];
    },
  });
}

export function useFlowReport(id: string | undefined) {
  const { companyId } = useCompany();
  return useQuery({
    queryKey: ["talent_flow_report", companyId, id],
    enabled: !!companyId && !!id,
    staleTime: Infinity, // a saved report never changes
    queryFn: async () => {
      const { data, error } = await supabase.from("talent_flow_reports").select("*").eq("company_id", companyId!).eq("id", id!).maybeSingle();
      if (error) throw error;
      return data as unknown as FlowReport | null;
    },
  });
}

export function useDeleteFlowReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("talent_flow_reports").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["talent_flow_reports"] }),
  });
}

/**
 * Re-read a saved report with the current matching rules. The same report is
 * updated in place for the whole workspace; nothing else about it changes.
 */
export function useRefreshFlowReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: FlowReport) => {
      const scope: Scope = { entity_ids: r.facility?.crustdata_entity_ids ?? [r.facility_company_id], company_id: r.facility_company_id, company_name: r.facility_name };
      const spec: FlowSpec = r.titles?.length ? { group: null, titles: r.titles } : { group: r.role_group as PullGroup, titles: [] };
      return call<{ report_id: string; refreshed?: boolean }>({ action: "flow_report", refresh: true, ...scope, ...specBody(spec) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["talent_flow_report"] });
      qc.invalidateQueries({ queryKey: ["talent_flow_reports"] });
    },
  });
}

interface Scope { entity_ids: number[]; company_id: number; company_name: string }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("company-enrichment", { body });
  if (error) throw new Error(error.message);
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as T;
}

const specBody = (s: FlowSpec) => (s.group ? { group: s.group } : { titles: s.titles });

/** How many joined and left in this role over five years. Two tiny counts, saved after the first ask. */
export function useFlowCount(scope: Scope | null, spec: FlowSpec | null) {
  return useQuery({
    queryKey: ["talent_flow_count", scope ? facilityKey(scope.company_id) : null, spec ? specKey(spec) : null],
    enabled: !!scope && !!spec,
    staleTime: Infinity,
    queryFn: async () => (await call<{ count: { hires: number | null; departures: number | null; limit: number; includes?: string[] } }>({ action: "flow_count", ...scope!, ...specBody(spec!) })).count,
  });
}

/** Pull the report once. The server saves it to the workspace and hands back its id. */
export function usePullFlowReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ scope, spec }: { scope: Scope; spec: FlowSpec }) =>
      call<{ report_id: string; existing: boolean }>({ action: "flow_report", ...scope, ...specBody(spec) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["talent_flow_reports"] }),
  });
}
