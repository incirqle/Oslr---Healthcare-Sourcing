CREATE TABLE public.signup_answers (
  user_id uuid PRIMARY KEY,
  company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  job_role text,
  hiring_for text,
  organization_name text,
  organization_domain text,
  hires_types text[] NOT NULL DEFAULT '{}',
  picked_roles text[] NOT NULL DEFAULT '{}',
  location text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.signup_answers TO authenticated;
GRANT ALL ON public.signup_answers TO service_role;
ALTER TABLE public.signup_answers ENABLE ROW LEVEL SECURITY;
CREATE INDEX signup_answers_company_id_idx ON public.signup_answers (company_id);

CREATE POLICY "Own answers or workspace admins can read"
ON public.signup_answers FOR SELECT TO authenticated
USING (user_id = (select auth.uid()) OR (company_id IS NOT NULL AND public.has_company_role((select auth.uid()), company_id, 'admin')));

CREATE POLICY "People save their own answers"
ON public.signup_answers FOR INSERT TO authenticated
WITH CHECK (user_id = (select auth.uid()) AND (company_id IS NULL OR company_id = public.get_user_company_id((select auth.uid()))));

CREATE POLICY "People update their own answers"
ON public.signup_answers FOR UPDATE TO authenticated
USING (user_id = (select auth.uid()))
WITH CHECK (user_id = (select auth.uid()) AND (company_id IS NULL OR company_id = public.get_user_company_id((select auth.uid()))));

CREATE TRIGGER signup_answers_updated_at BEFORE UPDATE ON public.signup_answers
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();