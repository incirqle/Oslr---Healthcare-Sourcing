CREATE TABLE public.talent_flow_access (
  email text PRIMARY KEY CHECK (email = lower(email)),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.talent_flow_access TO service_role;
ALTER TABLE public.talent_flow_access ENABLE ROW LEVEL SECURITY;

INSERT INTO public.talent_flow_access (email, note) VALUES
  ('steven@pitchsink.com', 'Steven Flutie-Davis'),
  ('doug@bakn.ai', 'Doug Leach, Bakken');

CREATE OR REPLACE FUNCTION public.user_has_talent_flow_access(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    JOIN public.talent_flow_access a ON a.email = lower(u.email)
    WHERE u.id = _user_id AND u.email_confirmed_at IS NOT NULL
  );
$$;
REVOKE ALL ON FUNCTION public.user_has_talent_flow_access(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_talent_flow_access(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.has_talent_flow_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.user_has_talent_flow_access((SELECT auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.has_talent_flow_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_talent_flow_access() TO authenticated, service_role;

ALTER POLICY "Workspace members read talent flow reports" ON public.talent_flow_reports
  USING (
    company_id = (SELECT public.get_user_company_id((SELECT auth.uid())))
    AND (SELECT public.has_talent_flow_access())
  );
ALTER POLICY "Workspace members delete talent flow reports" ON public.talent_flow_reports
  USING (
    company_id = (SELECT public.get_user_company_id((SELECT auth.uid())))
    AND (SELECT public.has_talent_flow_access())
  );