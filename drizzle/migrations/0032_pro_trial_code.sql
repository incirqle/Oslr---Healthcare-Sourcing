CREATE OR REPLACE FUNCTION public.redeem_beta_code(_code text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _cid uuid; _c text := lower(regexp_replace(coalesce(_code,''), '[\s_-]+', '', 'g'));
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in'; END IF;
  _cid := public.get_user_company_id(auth.uid());
  IF _c IN ('protrial7','protrial') THEN
    IF _cid IS NULL THEN RAISE EXCEPTION 'no_workspace'; END IF;
    IF EXISTS (SELECT 1 FROM public.beta_access WHERE company_id = _cid) THEN RETURN true; END IF;
    INSERT INTO public.beta_access (company_id, user_id, search_limit, enrich_limit, expires_at)
      VALUES (_cid, auth.uid(), 50, 500, now() + interval '7 days');
    INSERT INTO public.company_features (company_id, plan, agents_enabled) VALUES (_cid, 'pro', true)
      ON CONFLICT (company_id) DO UPDATE SET plan = 'pro', agents_enabled = true, updated_at = now();
    PERFORM public.grant_paid_credits(_cid, 500, 'protrial:' || _cid::text, 'Pro trial · 7 days');
    RETURN true;
  END IF;
  IF _c NOT IN ('olsrfriends2026', 'oslrfriends2026') THEN RETURN false; END IF;
  IF _cid IS NULL THEN RAISE EXCEPTION 'no_workspace'; END IF;
  IF EXISTS (SELECT 1 FROM public.beta_access WHERE company_id = _cid) THEN RETURN true; END IF;
  INSERT INTO public.beta_access (company_id, user_id, search_limit) VALUES (_cid, auth.uid(), 10);
  PERFORM public.grant_paid_credits(_cid, 25, 'beta:' || _cid::text, 'Beta pass');
  RETURN true;
END $function$;
REVOKE EXECUTE ON FUNCTION public.redeem_beta_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_beta_code(text) TO authenticated;