import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Search, Workflow } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { useFlowReports, type FlowReportSummary } from "@/hooks/useTalentFlow";
import { FacilityLogo } from "@/components/talent-flow/parts";
import { facilityHref } from "@/lib/talent-flow";

/** A typed website ("hss.edu", "https://www.hss.edu/careers") is looked up by its domain; anything else by name. */

function parseQuery(raw: string): { name: string; domain: string | null } | null {
  const v = raw.trim();
  if (v.length < 2) return null;
  const looksLikeSite = !/\s/.test(v) && /\.[a-z]{2,}/i.test(v);
  if (!looksLikeSite) return { name: v, domain: null };
  const domain = v.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  return { name: domain, domain };
}

export default function TalentFlow() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { data: reports, isLoading, error } = useFlowReports();

  const facilities = useMemo(() => {
    const m = new Map<string, { first: FlowReportSummary; reports: FlowReportSummary[] }>();
    for (const r of reports ?? []) {
      const f = m.get(r.facility_key) ?? { first: r, reports: [] };
      f.reports.push(r);
      m.set(r.facility_key, f);
    }
    return [...m.values()];
  }, [reports]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseQuery(q);
    if (parsed) navigate(facilityHref(parsed));
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="hero-panel rise grid gap-5 rounded-2xl p-5 sm:p-7 lg:grid-cols-[1.5fr_1fr] lg:items-end">
          <div>
            <p className="hero-muted flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.14em]"><Workflow className="h-4 w-4" />Talent Flow</p>
            <h1 className="mt-3 font-display text-[30px] font-bold leading-tight sm:text-[36px]">See where a facility's hires come from, and where its people go.</h1>
            <form onSubmit={submit} className="hero-glass mt-5 flex items-center gap-2 rounded-full py-1.5 pl-4 pr-1.5">
              <Search className="hero-muted h-4 w-4 shrink-0" />
              <label htmlFor="tf-facility" className="sr-only">Facility name or website</label>
              <input
                id="tf-facility"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Hospital, health system or practice, or its website"
                className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-[hsl(var(--hero-foreground))] placeholder:text-[hsl(var(--hero-foreground)/0.55)] focus:outline-none"
                autoComplete="off"
              />
              <button type="submit" disabled={!parseQuery(q)} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground active:scale-[0.97] disabled:opacity-50">
                Open facility <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {([["Saved reports", reports?.length ?? 0], ["Facilities", facilities.length]] as const).map(([l, v]) => (
              <div key={l} className="hero-glass rounded-xl px-4 py-3">
                <p className="hero-muted text-[12px]">{l}</p>
                <p className="mt-0.5 font-display text-2xl font-bold tabular-nums">{isLoading ? "–" : v}</p>
              </div>
            ))}
          </div>
        </div>

        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-display text-[17px] font-semibold text-foreground">Your saved reports</h2>
            <p className="text-[13px] text-muted-foreground">Each report is pulled once and kept. Reopening is free.</p>
          </div>
          {error ? (
            <p className="rounded-2xl border border-destructive/40 bg-destructive/5 px-5 py-6 text-[14px] text-foreground">Saved reports didn't load. Refresh the page to try again.</p>
          ) : isLoading ? (
            <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div>
          ) : facilities.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
              <p className="font-display text-[17px] font-semibold text-foreground">No reports yet</p>
              <p className="mx-auto mt-1.5 max-w-md text-[14px] text-muted-foreground">Open a facility above, choose a role such as doctors or nurses, and pull its report. It will be waiting here from then on.</p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {facilities.map(({ first, reports: list }, i) => (
                <article key={first.facility_key} className="rise rounded-2xl border border-border/70 bg-card p-5 shadow-sm" style={{ ["--i" as string]: i }}>
                  <div className="flex items-center gap-3.5">
                    <FacilityLogo name={first.facility_name} logo={first.facility_logo_url} domain={first.facility_domain} size={48} />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-[16.5px] font-semibold leading-tight text-foreground">{first.facility_name}</h3>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">{list.length} {list.length === 1 ? "report" : "reports"}</p>
                    </div>
                    <Link to={facilityHref({ name: first.facility_name, domain: first.facility_domain, id: first.facility_company_id })} className="shrink-0 rounded-full border border-border px-3.5 py-1.5 text-[13px] font-medium text-foreground transition-colors duration-150 hover:bg-muted">
                      New role
                    </Link>
                  </div>
                  <ul className="mt-4 space-y-1.5">
                    {list.map((r) => (
                      <li key={r.id}>
                        <Link to={`/talent-flow/reports/${r.id}`} className="group flex items-center gap-3 rounded-xl bg-muted/50 px-3.5 py-2.5 transition-[background-color,transform] duration-150 ease-out hover:bg-primary/10 active:scale-[0.99]">
                          <span className="min-w-0 flex-1">
                            <span className="block text-[14px] font-medium leading-snug text-foreground">{r.label}</span>
                            <span className="block text-[12.5px] text-muted-foreground">Pulled {new Date(r.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
                          </span>
                          <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground"><span className="font-semibold text-foreground">+{r.hires_count}</span> in · <span className="font-semibold text-foreground">−{r.departures_count}</span> out</span>
                          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppLayout>
  );
}
