import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { useCompanyBrief, type PullGroup } from "@/hooks/useCompanyBrief";
import { facilityKey, specKey, useFlowCount, useFlowReports, usePullFlowReport, type FlowSpec } from "@/hooks/useTalentFlow";
import { GROUP_LABEL, GROUP_ORDER, OWNERSHIP_LABEL, fmtCount } from "@/components/company-intel/brief-utils";
import { FacilityLogo, Panel, RankList, Stat } from "@/components/talent-flow/parts";
import { HeadcountChart } from "@/components/talent-flow/Charts";
import { staffByState } from "@/lib/talent-flow";
import { cn } from "@/lib/utils";

const MAX_TITLES = 8;

export default function TalentFlowFacility() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const name = params.get("name")?.trim() || null;
  const domain = params.get("domain");
  const idParam = Number(params.get("id"));
  const companyId = Number.isInteger(idParam) && idParam > 0 ? idParam : null;

  const s = useCompanyBrief({ open: true, companyName: name, domain, companyId });
  const base = s.base;
  const { data: reports } = useFlowReports();
  const pull = usePullFlowReport();

  const [group, setGroup] = useState<PullGroup | null>(null);
  const [titles, setTitles] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const spec: FlowSpec | null = titles.length ? { group: null, titles } : group ? { group, titles: [] } : null;

  const scope = useMemo(() => (base ? { entity_ids: base.crustdata_entity_ids, company_id: base.company_id, company_name: name ?? base.display_name } : null), [base, name]);
  const count = useFlowCount(scope, spec);
  const mine = useMemo(() => (base ? (reports ?? []).filter((r) => r.facility_key === facilityKey(base.company_id)) : []), [reports, base]);
  const saved = spec ? mine.find((r) => r.spec_key === specKey(spec)) : undefined;

  const addTitle = (e: FormEvent) => {
    e.preventDefault();
    const t = draft.trim().toLowerCase().replace(/\s+/g, " ");
    if (t.length < 2 || titles.includes(t) || titles.length >= MAX_TITLES) return;
    setTitles([...titles, t]);
    setGroup(null);
    setDraft("");
  };

  const run = () => {
    if (!scope || !spec) return;
    pull.mutate({ scope, spec }, {
      onSuccess: (r) => navigate(`/talent-flow/reports/${r.report_id}`),
      onError: (e) => toast.error(e instanceof Error ? e.message : "The report didn't finish. Try again."),
    });
  };

  if (!name) {
    return <AppLayout><div className="mx-auto max-w-md py-24 text-center"><p className="font-display text-[18px] font-semibold text-foreground">No facility chosen</p><Link to="/talent-flow" className="mt-3 inline-block text-[14px] font-medium text-foreground underline underline-offset-4">Back to Talent Flow</Link></div></AppLayout>;
  }

  const hc = base?.headcount;
  const states = staffByState(hc?.by_region).slice(0, 8);
  const groups = GROUP_ORDER.map((g) => ({ g, count: s.preview?.groups.find((x) => x.group === g)?.count ?? null }));
  const joined = count.data?.hires ?? null, left = count.data?.departures ?? null, limit = count.data?.limit ?? 200;
  const overLimit = (joined ?? 0) > limit || (left ?? 0) > limit;

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5">
        <Link to="/talent-flow" className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"><ArrowLeft className="h-4 w-4" />Talent Flow</Link>

        {s.baseState === "empty" || s.baseState === "error" ? (
          <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
            <p className="font-display text-[18px] font-semibold text-foreground">{s.baseState === "empty" ? `We couldn't find "${name}"` : "This facility didn't load"}</p>
            <p className="mx-auto mt-1.5 max-w-md text-[14px] text-muted-foreground">{s.baseState === "empty" ? "Try its full name, or its website address, such as ouhealth.com." : "Go back and open it again to retry."}</p>
          </div>
        ) : (
          <>
            <header className="rise flex flex-wrap items-center gap-4 rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
              <FacilityLogo name={base?.display_name ?? name} logo={base?.logo_url} domain={base?.company_website_domain ?? domain} size={60} />
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{base?.display_name ?? name}</h1>
                {base ? (
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[14px] text-muted-foreground">
                    {[OWNERSHIP_LABEL[base.ownership.model], [base.hq_city, base.hq_state].filter(Boolean).join(", "), base.company_website_domain].filter(Boolean).map((x) => <span key={x}>{x}</span>)}
                  </p>
                ) : <Skeleton className="mt-2 h-4 w-64" />}
              </div>
            </header>

            <div className="grid gap-4 sm:grid-cols-3">
              <Stat i={0} label="Team size today" value={base ? fmtCount(hc?.total ?? null) : <Skeleton className="h-7 w-20" />} sub="public profiles counted" />
              <Stat i={1} label="Change in 1 year" value={base ? (hc?.yoy_percent != null ? `${hc.yoy_percent >= 0 ? "+" : "−"}${Math.abs(hc.yoy_percent).toFixed(1)}%` : "–") : <Skeleton className="h-7 w-20" />} sub={hc?.yoy_absolute != null ? `${hc.yoy_absolute >= 0 ? "+" : "−"}${Math.abs(hc.yoy_absolute).toLocaleString()} people` : undefined} />
              <Stat i={2} label="Joined and left, 2 years" value={s.preview ? <><span>+{fmtCount(s.preview.movement.hires)}</span><span className="mx-2 text-muted-foreground">/</span><span>−{fmtCount(s.preview.movement.departures)}</span></> : <Skeleton className="h-7 w-28" />} sub="all staff, every role" />
            </div>

            <Panel title="Build a report" hint="Choose who to look at. The report covers the last five years, is pulled once, and stays saved for your whole workspace." className="ring-1 ring-primary/25">
              <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
                <div className="space-y-5">
                  <div>
                    <p className="mb-2 text-[13px] font-semibold text-foreground">Role group</p>
                    <div className="flex flex-wrap gap-2">
                      {groups.map(({ g, count: n }) => {
                        const on = group === g && !titles.length;
                        const has = mine.some((r) => r.spec_key === `g:${g}`);
                        return (
                          <button key={g} type="button" aria-pressed={on} onClick={() => { setGroup(g); setTitles([]); }}
                            className={cn("inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13.5px] font-medium transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97]",
                              on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:border-primary/50")}>
                            {has && <Check className="h-3.5 w-3.5" aria-label="Report saved" />}
                            {GROUP_LABEL[g]}
                            <span className={cn("tabular-nums", on ? "text-primary-foreground/75" : "text-muted-foreground")}>{s.previewState === "loading" ? "…" : n === null ? "" : fmtCount(n)}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-2 text-[12.5px] text-muted-foreground">The number beside each group is how many work there today.</p>
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-semibold text-foreground">Or exact job titles</p>
                    <form onSubmit={addTitle} className="flex gap-2">
                      <label htmlFor="tf-title" className="sr-only">Job title</label>
                      <input id="tf-title" value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={60} placeholder="Orthopedic surgeon, OR nurse, spine PA"
                        className="h-10 min-w-0 flex-1 rounded-full border border-border bg-background px-4 text-[14px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25" />
                      <button type="submit" disabled={draft.trim().length < 2 || titles.length >= MAX_TITLES} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-[13.5px] font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97] disabled:opacity-40"><Plus className="h-4 w-4" />Add</button>
                    </form>
                    {titles.length > 0 && (
                      <ul className="mt-2.5 flex flex-wrap gap-1.5">
                        {titles.map((t) => (
                          <li key={t} className="inline-flex items-center gap-1 rounded-full bg-primary/15 py-1 pl-3 pr-1 text-[13px] font-medium capitalize text-foreground">
                            {t}
                            <button type="button" aria-label={`Remove ${t}`} onClick={() => setTitles(titles.filter((x) => x !== t))} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-foreground/10"><X className="h-3.5 w-3.5" /></button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-2 text-[12.5px] text-muted-foreground">Both spellings and the titles that mean the same job are counted too, so "orthopedic surgeon" also finds orthopaedic, spine, hand and joint surgeons. Up to {MAX_TITLES}.</p>
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-4 rounded-2xl bg-muted/50 p-5">
                  {!spec ? (
                    <p className="text-[14px] leading-relaxed text-muted-foreground">Pick a role group or add a title to see how many people joined and left in that role.</p>
                  ) : (
                    <div>
                      <p className="text-[13px] text-muted-foreground">Last five years · <span className="font-medium capitalize text-foreground">{titles.length ? titles.join(", ") : GROUP_LABEL[group!]}</span></p>
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        {([["Joined", joined, "bg-primary"], ["Left", left, "bg-[hsl(var(--flow-out))]"]] as const).map(([l, v, dot]) => (
                          <div key={l} className="rounded-xl bg-card px-4 py-3 shadow-sm">
                            <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground"><span className={cn("h-2 w-2 rounded-full", dot)} />{l}</p>
                            <div className="mt-1 font-display text-[26px] font-semibold leading-none tabular-nums text-foreground">{count.isLoading ? <Skeleton className="h-7 w-12" /> : v === null ? "–" : v.toLocaleString()}</div>
                          </div>
                        ))}
                      </div>
                      {(count.data?.includes?.length ?? 0) > titles.length && <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">Searching for: {count.data!.includes!.join(", ")}.</p>}
                      {count.error && <p className="mt-2 text-[13px] text-destructive">The count didn't load. You can still pull the report.</p>}
                      <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
                        Profiles found, before trainees, side roles and other jobs with a similar title are taken out.
                        {overLimit && ` The report reads the ${limit} most recent each way.`}
                      </p>
                    </div>
                  )}
                  {saved ? (
                    <Link to={`/talent-flow/reports/${saved.id}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[14.5px] font-semibold text-primary-foreground active:scale-[0.97]">Open saved report <ArrowRight className="h-4 w-4" /></Link>
                  ) : (
                    <button type="button" onClick={run} disabled={!spec || !scope || pull.isPending || (count.isSuccess && (joined ?? 0) + (left ?? 0) === 0)}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[14.5px] font-semibold text-primary-foreground transition-transform duration-150 ease-out active:scale-[0.97] disabled:opacity-45">
                      {pull.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Reading profiles…</> : <>Pull report <ArrowRight className="h-4 w-4" /></>}
                    </button>
                  )}
                </div>
              </div>
            </Panel>

            {mine.length > 0 && (
              <Panel title="Saved for this facility">
                <div className="flex flex-wrap gap-2">
                  {mine.map((r) => (
                    <Link key={r.id} to={`/talent-flow/reports/${r.id}`} className="inline-flex items-center gap-2.5 rounded-full border border-border bg-background px-4 py-2 text-[13.5px] font-medium text-foreground transition-[border-color,transform] duration-150 ease-out hover:border-primary/60 active:scale-[0.97]">
                      {r.label}<span className="tabular-nums text-muted-foreground">+{r.hires_count} · −{r.departures_count}</span><ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </Link>
                  ))}
                </div>
              </Panel>
            )}

            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <Panel title="Team size over time" hint="Everyone on public profiles, all roles.">
                {base ? <HeadcountChart series={hc?.timeseries ?? []} /> : <Skeleton className="h-[220px] w-full rounded-xl" />}
              </Panel>
              <Panel title="Where staff work" hint="By state.">
                {base ? <RankList tone="plain" rows={states.map((x) => ({ key: x.place, name: x.place, count: x.count }))} empty="No locations on record." /> : <Skeleton className="h-[220px] w-full rounded-xl" />}
              </Panel>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
