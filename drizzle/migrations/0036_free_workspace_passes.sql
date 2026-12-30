CREATE TABLE public.free_workspace_passes (
  email text PRIMARY KEY CHECK (email = lower(email)),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.free_workspace_passes TO service_role;
ALTER TABLE public.free_workspace_passes ENABLE ROW LEVEL SECURITY;

INSERT INTO public.free_workspace_passes (email, note)
VALUES ('doug@bakn.ai', 'Doug Leach, Bakken. Part of the company; free forever, approved by owner.');

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _company_id uuid; _invite_token text; _inv public.company_invites; _pass_note text;
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name) VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', ''));
  _invite_token := NEW.raw_user_meta_data->>'invite_token';
  IF _invite_token IS NOT NULL THEN
    SELECT * INTO _inv FROM public.company_invites
    WHERE token = _invite_token AND accepted_at IS NULL AND lower(email) = lower(NEW.email) LIMIT 1;
  END IF;
  IF _inv.id IS NOT NULL THEN
    UPDATE public.profiles SET company_id = _inv.company_id WHERE user_id = NEW.id;
    INSERT INTO public.user_roles (user_id, company_id, role) VALUES (NEW.id, _inv.company_id, _inv.role);
    PERFORM public.apply_invite_limit(_inv.company_id, NEW.id, _inv.monthly_limit);
    UPDATE public.company_invites SET accepted_at = now() WHERE id = _inv.id;
  ELSE
    INSERT INTO public.companies (name) VALUES (COALESCE(split_part(NEW.email, '@', 1), 'My') || '''s Team') RETURNING id INTO _company_id;
    UPDATE public.profiles SET company_id = _company_id WHERE user_id = NEW.id;
    INSERT INTO public.user_roles (user_id, company_id, role) VALUES (NEW.id, _company_id, 'admin');
    INSERT INTO public.company_onboarding (company_id) VALUES (_company_id) ON CONFLICT (company_id) DO NOTHING;
    -- Owner-approved people get a permanently free Enterprise workspace of their own.
    SELECT COALESCE(note, 'Free forever, approved by owner.') INTO _pass_note
      FROM public.free_workspace_passes WHERE email = lower(NEW.email);
    IF FOUND THEN
      INSERT INTO public.billing_exemptions (company_id, note, unlimited_access)
        VALUES (_company_id, _pass_note, true)
        ON CONFLICT (company_id) DO UPDATE SET unlimited_access = true, note = EXCLUDED.note;
      INSERT INTO public.company_features (company_id, plan, agents_enabled)
        VALUES (_company_id, 'enterprise', true)
        ON CONFLICT (company_id) DO UPDATE SET plan = 'enterprise', agents_enabled = true, updated_at = now();
    END IF;
  END IF;
  RETURN NEW;
END; $function$;