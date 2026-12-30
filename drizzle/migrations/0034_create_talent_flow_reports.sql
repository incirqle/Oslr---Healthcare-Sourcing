CREATE TABLE public.talent_flow_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  facility_company_id bigint NOT NULL,
  facility_key text NOT NULL,
  facility_name text NOT NULL,
  facility_logo_url text,
  facility_domain text,
  spec_key text NOT NULL,
  role_group text,
  titles text[] NOT NULL DEFAULT '{}',
  label text NOT NULL,
  window_months integer NOT NULL DEFAULT 60,
  hires_count integer NOT NULL DEFAULT 0,
  departures_count integer NOT NULL DEFAULT 0,
  facility jsonb NOT NULL DEFAULT '{}'::jsonb,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, facility_key, spec_key)
);
CREATE INDEX talent_flow_reports_company_created_idx ON public.talent_flow_reports (company_id, created_at DESC);
GRANT SELECT, DELETE ON public.talent_flow_reports TO authenticated;
GRANT ALL ON public.talent_flow_reports TO service_role;
ALTER TABLE public.talent_flow_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Workspace members read talent flow reports" ON public.talent_flow_reports
  FOR SELECT TO authenticated
  USING (company_id = (select public.get_user_company_id((select auth.uid()))));
CREATE POLICY "Workspace members delete talent flow reports" ON public.talent_flow_reports
  FOR DELETE TO authenticated
  USING (company_id = (select public.get_user_company_id((select auth.uid()))));