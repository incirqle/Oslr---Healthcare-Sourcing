/**
 * onboarding-discovery: the "help fill your roles" moment for new accounts.
 *
 *   action "jobs"     { company }  Identify the employer (free), then look at
 *                     its recent doctor and nursing job posts only. At most 14
 *                     posts are read (two small searches); results are shared
 *                     and cached 30 days so a repeat visitor costs nothing.
 *   action "preview"  { role, location?, exclude_company_id? }  Exactly two
 *                     clinicians who fit the role nearby, first name + last
 *                     initial, headshot and workplace logo. Never a count.
 *                     Up to 6 profiles read per uncached call (re-checked here), cached 30 days.
 *
 * Signed-in callers only, with a daily cap on uncached lookups per user.
 */
import "../_shared/clinician-engine/lib/crustdata-killswitch.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { resolveCaller } from "../_shared/clinician-engine/lib/auth.ts";
import { classifyTitle, fullState, pickClinicalJobs, previewName, previewQuery, type JobInput } from "../_shared/onboarding/clinical-jobs.ts";

// deno-lint-ignore no-explicit-any
type Any = any;
const DAY = 86_400_000;
const TTL = 30 * DAY;
const DAILY_UNCACHED_LIMIT = 20;
const CUR = "experience.employment_details.current";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function cd(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: Any }> {
  const key = Deno.env.get("CRUSTDATA_API_KEY");
  if (!key) return { ok: false, status: 500, data: null };
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(`https://api.crustdata.com${path}`, {
      method: "POST",
      headers: { Authorization: `Token ${key}`, "Content-Type": "application/json", "x-api-version": "2025-11-01" },
      body: JSON.stringify(body),
    });
    if (r.status === 429 && attempt === 0) { await new Promise((res) => setTimeout(res, 1500)); continue; }
    const text = await r.text();
    let data: Any = null;
    try { data = JSON.parse(text); } catch { /* not json */ }
    return { ok: r.ok, status: r.status, data };
  }
  return { ok: false, status: 429, data: null };
}

function normDomain(v: string): string | null {
  const s = v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s) ? s : null;
}

function cacheKey(...parts: string[]) {
  return `onb:v1:${parts.map((p) => p.toLowerCase().replace(/\s+/g, " ").trim()).join(":")}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const caller = await resolveCaller(supabase, req);
  if (!caller) return json({ error: "Please sign in again." }, 401);

  let body: Any;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400); }
  const action = body?.action;
  const started = Date.now();

  const readCache = async (key: string) => {
    const { data } = await supabase.from("company_enrichment_cache").select("data, created_at").eq("cache_key", key).maybeSingle();
    if (data && Date.now() - new Date(data.created_at).getTime() < TTL) return data.data;
    return null;
  };
  const writeCache = (key: string, companyId: number, data: unknown) =>
    supabase.from("company_enrichment_cache").upsert({ cache_key: key, company_id: companyId, data, created_at: new Date().toISOString() });

  /** Daily cap on paid (uncached) lookups per person, so the moment can't be farmed. */
  const allowUncached = async () => {
    const since = new Date(Date.now() - DAY).toISOString();
    const { count } = await supabase.from("search_meter_events").select("id", { count: "exact", head: true })
      .eq("user_id", caller.userId).eq("kind", "onboarding").gte("created_at", since);
    if ((count ?? 0) >= DAILY_UNCACHED_LIMIT) return false;
    await supabase.from("search_meter_events").insert({ user_id: caller.userId, kind: "onboarding" });
    return true;
  };

  if (action === "jobs") {
    const input = typeof body.company === "string" ? body.company.trim().slice(0, 200) : "";
    if (input.length < 2) return json({ error: "Enter your organization's name or website." }, 400);
    const domain = normDomain(input);
    const key = cacheKey("jobs", domain ?? input);
    const cached = await readCache(key);
    if (cached) return json({ ...cached, debug: { cache: true, ms: Date.now() - started, provider_records: 0 } });
    if (!(await allowUncached())) return json({ error: "Daily limit reached. Try again tomorrow." }, 429);

    const id = await cd("/company/identify", domain ? { domains: [domain] } : { names: [input] });
    if (id.status === 402) return json({ error: "Lookup unavailable right now.", insufficientCredits: true }, 503);
    const match = Array.isArray(id.data) ? id.data[0]?.matches?.[0]?.company_data?.basic_info : null;
    if (!match?.crustdata_company_id) {
      const empty = { company: null, jobs: [] };
      return json({ ...empty, debug: { cache: false, ms: Date.now() - started, provider_records: 0, identify_status: id.status } });
    }
    const companyId: number = match.crustdata_company_id;
    const company = {
      id: companyId,
      name: match.name ?? input,
      domain: normDomain(match.primary_domain ?? "") ?? domain,
      logo: typeof match.logo_permalink === "string" ? match.logo_permalink : null,
    };
    const since = new Date(Date.now() - 180 * DAY).toISOString().slice(0, 10);
    const base = [
      { field: "company.basic_info.company_id", type: "=", value: companyId },
      { field: "metadata.date_added", type: "=>", value: since },
    ];
    const fields = ["job_details.title", "job_details.url", "location.city", "location.state", "metadata.date_added"];
    const sorts = [{ field: "metadata.date_added", order: "desc" }];
    const anyOf = (terms: string[]) => ({ op: "or", conditions: terms.map((t) => ({ field: "job_details.title", type: "(.)", value: t })) });
    const [docs, nurses] = await Promise.all([
      cd("/job/search", { filters: { op: "and", conditions: [...base, anyOf(["physician", "surgeon", "hospitalist", "crna", "nurse practitioner", "physician assistant", "anesthesiologist", "md"])] }, limit: 8, fields, sorts }),
      cd("/job/search", { filters: { op: "and", conditions: [...base, anyOf(["registered nurse", "rn", "charge nurse", "nurse manager"])]  }, limit: 6, fields, sorts }),
    ]);
    const rows: Any[] = [...(docs.data?.job_listings ?? []), ...(nurses.data?.job_listings ?? [])];
    const inputs: JobInput[] = rows.map((r) => ({
      title: r?.job_details?.title ?? "",
      url: r?.job_details?.url ?? null,
      city: r?.location?.city ?? null,
      state: fullState(r?.location?.state) ?? r?.location?.state ?? null,
      posted: r?.metadata?.date_added ?? null,
    }));
    const jobs = pickClinicalJobs(inputs, 4);
    const result = { company, jobs };
    if (docs.ok && nurses.ok) await writeCache(key, companyId, result);
    return json({ ...result, debug: { cache: false, ms: Date.now() - started, provider_records: rows.length } });
  }

  if (action === "preview") {
    const role = typeof body.role === "string" ? body.role.trim().slice(0, 120) : "";
    if (role.length < 2) return json({ error: "Tell us the role." }, 400);
    const state = fullState(typeof body.location === "string" ? body.location : null);
    const exclude = Number.isInteger(body.exclude_company_id) ? body.exclude_company_id as number : null;
    const q = previewQuery(role);
    const key = cacheKey("pv3", q.phrase, q.specialty ?? "-", state ?? "us", String(exclude ?? 0));
    const cached = await readCache(key);
    if (cached) return json({ ...cached, debug: { cache: true, ms: Date.now() - started, provider_records: 0, query: q, state } });
    if (!(await allowUncached())) return json({ error: "Daily limit reached. Try again tomorrow." }, 429);

    const fields = ["basic_profile.name", "basic_profile.headline", "basic_profile.profile_picture_permalink", "basic_profile.location", CUR];
    const search = (specialty: string | null) => {
      const conditions: Any[] = [{ field: `${CUR}.title`, type: "[.]", value: q.phrase }];
      for (const w of ["student", "recruit", "assistant to", "scribe", "liaison"]) conditions.push({ field: `${CUR}.title`, type: "(!)", value: w });
      if (q.phrase !== "physician assistant" && q.phrase !== "nurse practitioner") conditions.push({ field: `${CUR}.title`, type: "(!)", value: "assistant" });
      if (specialty) conditions.push({ field: `${CUR}.title`, type: "(.)", value: specialty });
      if (state) conditions.push({ field: "basic_profile.location.full_location", type: "(.)", value: state });
      if (exclude) conditions.push({ field: `${CUR}.company_id`, type: "not_in", value: [exclude] });
      return cd("/person/search", { filters: { op: "and", conditions }, limit: 6, fields });
    };
    // The provider's phrase and place matches are loose ("West Virginia" for
    // Virginia, a CEO for "physician assistant"): re-check every row here.
    const fits = (p: Any) => {
      const cur = (p?.experience?.employment_details?.current ?? [])[0] ?? {};
      const title = String(cur.title ?? "").toLowerCase();
      if (!title.includes(q.phrase.toLowerCase())) return false;
      if ((q.phrase === "nurse" || q.phrase === "nurse manager") && classifyTitle(title) !== "nursing") return false;
      if (state && String(p?.basic_profile?.location?.state ?? "").toLowerCase() !== state.toLowerCase()) return false;
      return true;
    };
    const withPhotoFirst = (rs: Any[]) => [...rs].sort((a, b) => Number(!!b?.basic_profile?.profile_picture_permalink) - Number(!!a?.basic_profile?.profile_picture_permalink));
    let res = await search(q.specialty);
    let rows: Any[] = (res.data?.profiles ?? []).filter(fits);
    let records = (res.data?.profiles ?? []).length;
    if (rows.length < 2 && q.specialty) {
      res = await search(null);
      const more = (res.data?.profiles ?? []).filter(fits);
      records += (res.data?.profiles ?? []).length;
      const seen = new Set(rows.map((r) => r?.basic_profile?.name));
      rows = [...rows, ...more.filter((r: Any) => !seen.has(r?.basic_profile?.name))];
    }
    const people = withPhotoFirst(rows).slice(0, 2).map((p) => {
      const bp = p?.basic_profile ?? {};
      const cur = (p?.experience?.employment_details?.current ?? [])[0] ?? {};
      return {
        name: previewName(bp.name ?? ""),
        photo: bp.profile_picture_permalink || null,
        title: cur.title || bp.headline || "",
        workplace: cur.name ?? null,
        workplace_logo: cur.company_profile_picture_permalink || null,
        city: bp.location?.city ?? null,
        state: bp.location?.state ?? null,
        years: typeof cur.years_at_company_raw === "number" ? cur.years_at_company_raw : null,
      };
    });
    const result = { people };
    if (res.ok) await writeCache(key, exclude ?? 0, result);
    return json({ ...result, debug: { cache: false, ms: Date.now() - started, provider_records: records, query: q, state } });
  }

  return json({ error: "Unknown action" }, 400);
});
