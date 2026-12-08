import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SearchAnalytics as Data } from "@/lib/buildSearchAnalytics";
import { VERDICTS } from "@/lib/buildSearchAnalytics";
import type { CriterionVerdict } from "./SearchResults";
import { VERDICT_LABEL } from "./EngineDetails";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toTitleCase } from "./candidate-ui";
import { TalentMap } from "./TalentMap";
import { OrgLogo, PersonAvatar, faviconUrl } from "./Avatars";
import { useState } from "react";
import type { Candidate } from "./SearchResults";
import { placeOf, stateOf } from "@/lib/buildSearchAnalytics";
import { ArrowLeft } from "lucide-react";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-[12.5px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1.5 font-display text-[28px] font-semibold tabular-nums leading-none text-foreground">{value}</p>
      {hint && <p className="mt-1.5 text-[12.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export type AnalyticsFilter =
  | { kind: "criterion"; id: string; status: CriterionVerdict; label: string }
  | { kind: "state"; state: string; label: string }
  | { kind: "city"; city: string; state: string; label: string }
  | { kind: "employer"; employer: string; label: string };

/** Verdict colors, same tokens as the results table. Used for verdicts only. */
export const VERDICT_FILL: Record<CriterionVerdict, string> = {
  met: "#0A1F44",
  partial: "#5A7090",
  unknown: "#BCC6D3",
  not_met: "#E4E8EE",
};
const CATEGORY_FILL = "#7AC5B0";
const MILITARY_LABEL: Record<string, string> = { active: "Active duty", reserve: "Guard or Reserve", likely_reserve: "Likely Guard or Reserve", veteran: "Veteran" };

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card p-5">
      <h3 className="font-display text-[16px] font-semibold text-foreground">{title}</h3>
      {note && <p className="mt-1 text-[13.5px] text-muted-foreground">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-[14px] text-muted-foreground">{children}</p>;
}

/** Plain list bars for categories (no verdict colors). */
function CountList({ items, empty }: { items: { name: string; count: number }[]; empty: string }) {
  if (items.length === 0) return <Empty>{empty}</Empty>;
  const max = Math.max(...items.map((i) => i.count), 1);
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-[14px]">
          <span className="truncate text-foreground" title={i.name}>{i.name}</span>
          <span className="tabular-nums font-medium text-foreground">{i.count}</span>
          <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <span className="block h-full origin-left rounded-full" style={{ background: CATEGORY_FILL, transform: `scaleX(${i.count / max})` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

const tooltipStyle = { background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12, color: "hsl(var(--popover-foreground))" };

export function SearchAnalytics({ data, onFilter, onAddCriteria, candidates = [] }: { data: Data; onFilter: (f: AnalyticsFilter) => void; onAddCriteria?: () => void; candidates?: Candidate[] }) {
  const [focusState, setFocusState] = useState<string | null>(null);
  const [focusCity, setFocusCity] = useState<string | null>(null);
  const pickState = (st: string | null) => { setFocusState(st); setFocusCity(null); };
  const pickCity = (city: string, state: string) => { setFocusState(state); setFocusCity(`${city}|${state}`); };
  const inView = focusCity ? candidates.filter((c) => placeOf(c) === focusCity)
    : focusState ? candidates.filter((c) => stateOf(c) === focusState) : [];
  const viewEmployers = (() => {
    const m = new Map<string, { n: number; logo: string | null; domain: string | null }>();
    for (const c of inView) {
      const e = (c.current_employer ?? "").trim(); if (!e) continue;
      const cur = m.get(e) ?? { n: 0, logo: null, domain: null };
      m.set(e, { n: cur.n + 1, logo: cur.logo ?? c.company_logo_url ?? null, domain: cur.domain ?? c.company_domain ?? null });
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6);
  })();
  const stateCities = focusState ? data.places.filter((p) => p.state === focusState) : [];
  const coverageRows = data.coverage.map((c) => ({ id: c.id, name: c.must_have ? `${c.title} (must-have)` : c.title, ...c.counts }));
  const employerTotal = data.employer.private_practice + data.employer.hospital_employed + data.employer.unknown;
  const addButton = onAddCriteria && (
    <Button size="sm" onClick={onAddCriteria} className="mt-3 h-9 gap-1.5"><Plus className="h-4 w-4" /> Add ranking criteria</Button>
  );

  const kept = data.funnel.met_must_haves;
  const pct = (n: number) => (kept > 0 ? `${Math.round((n / kept) * 100)}%` : "0%");
  const yearsKnown = data.years.reduce((a, b) => a + b.count, 0);
  const senior = (data.years[2]?.count ?? 0) + (data.years[3]?.count ?? 0);
  const topState = data.states[0];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Candidates" value={kept.toLocaleString()} hint={data.funnel.provider_total ? `From ${data.funnel.provider_total.toLocaleString()} matching profiles` : undefined} />
        <Stat label="States" value={String(data.states.length)} hint={topState ? `Most in ${toTitleCase(topState.name)}` : "No state listed"} />
        <Stat label="Private practice" value={pct(data.employer.private_practice)} hint={`${pct(data.employer.hospital_employed)} hospital or health system`} />
        <Stat label="10+ years in practice" value={yearsKnown > 0 ? `${Math.round((senior / yearsKnown) * 100)}%` : "Not listed"} hint={yearsKnown > 0 ? `Of ${yearsKnown} with dates listed` : undefined} />
      </div>

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-[16px] font-semibold text-foreground">Where they are</h3>
          <p className="text-[13.5px] text-muted-foreground">
            {data.located > 0 ? `${data.located} of ${kept} list a US state. Click a state to zoom in, then a city to see who is there.` : "No US state is listed on these profiles."}
          </p>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <TalentMap states={data.states} places={data.places} selected={focusState} selectedCity={focusCity}
            onSelect={pickState} onSelectCity={pickCity} />
          {focusState ? (
            <div className="min-w-0">
              <button type="button" onClick={() => focusCity ? setFocusCity(null) : pickState(null)}
                className="mb-3 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground">
                <ArrowLeft className="h-3.5 w-3.5" /> {focusCity ? `All of ${toTitleCase(focusState)}` : "All states"}
              </button>
              <p className="font-display text-[18px] font-semibold text-foreground">
                {focusCity ? `${toTitleCase(focusCity.split("|")[0])}, ${toTitleCase(focusState)}` : toTitleCase(focusState)}
              </p>
              <p className="text-[13px] text-muted-foreground">{inView.length} {inView.length === 1 ? "candidate" : "candidates"}</p>
              {!focusCity && stateCities.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {stateCities.slice(0, 12).map((c) => (
                    <button type="button" key={c.city} onClick={() => pickCity(c.city, c.state)}
                      className="rounded-full border border-border px-2.5 py-1 text-[12.5px] text-foreground hover:bg-muted/50">
                      {toTitleCase(c.city)} <span className="tabular-nums text-muted-foreground">{c.count}</span>
                    </button>
                  ))}
                </div>
              )}
              {viewEmployers.length > 0 && (
                <>
                  <p className="mb-1.5 mt-4 text-[12.5px] font-medium uppercase tracking-wide text-muted-foreground">Top employers</p>
                  <ul className="grid grid-cols-1 gap-1.5">
                    {viewEmployers.map(([name, e]) => {
                      const share = inView.length ? e.n / inView.length : 0;
                      return (
                        <li key={name}>
                          <button type="button" onClick={() => onFilter({ kind: "employer", employer: name, label: `At ${toTitleCase(name)}` })}
                            className="group flex w-full items-center gap-2.5 rounded-lg border border-border bg-background/40 px-2.5 py-2 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 active:scale-[0.99]">
                            <OrgLogo name={name} src={e.logo} fallbackSrc={faviconUrl(e.domain)} className="h-8 w-8" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13.5px] font-medium text-foreground">{toTitleCase(name)}</span>
                              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                                <span className="block h-full origin-left rounded-full bg-primary" style={{ transform: `scaleX(${share})` }} />
                              </span>
                            </span>
                            <span className="tabular-nums text-[13px] font-semibold text-foreground">{e.n}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              <p className="mb-1.5 mt-4 text-[12.5px] font-medium uppercase tracking-wide text-muted-foreground">Candidates</p>
              <ul className="max-h-[360px] space-y-0.5 overflow-y-auto pr-1">
                {inView.slice(0, 50).map((c) => (
                  <li key={c.id} className="flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-muted/40">
                    <div className="relative shrink-0">
                      <PersonAvatar name={c.full_name} src={c.profile_pic_url} className="h-10 w-10 ring-1 ring-border" />
                      {c.current_employer && (
                        <OrgLogo name={c.current_employer} src={c.company_logo_url} fallbackSrc={faviconUrl(c.company_domain)}
                          className="absolute -bottom-1 -right-1 h-[18px] w-[18px] rounded ring-2 ring-card" textClassName="text-[7px]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium text-foreground">{toTitleCase(c.full_name)}</p>
                      {c.title && <p className="truncate text-[12.5px] text-muted-foreground">{toTitleCase(c.title)}</p>}
                      {c.current_employer && <p className="truncate text-[12px] text-muted-foreground/80">{toTitleCase(c.current_employer)}</p>}
                    </div>
                  </li>
                ))}
              </ul>
              {inView.length > 0 && (
                <Button size="sm" className="mt-3 w-full"
                  onClick={() => focusCity
                    ? onFilter({ kind: "city", city: focusCity.split("|")[0], state: focusState, label: `In ${toTitleCase(focusCity.split("|")[0])}, ${toTitleCase(focusState)}` })
                    : onFilter({ kind: "state", state: focusState, label: `In ${toTitleCase(focusState)}` })}>
                  Open {inView.length} in candidate list
                </Button>
              )}
            </div>
          ) : (
          <div className="min-w-0">
            <p className="mb-2 text-[12.5px] font-medium uppercase tracking-wide text-muted-foreground">Top states</p>
            {data.states.length === 0 ? <Empty>None listed.</Empty> : (
              <ul className="space-y-1">
                {data.states.slice(0, 8).map((st) => (
                  <li key={st.name}>
                    <button type="button" onClick={() => pickState(st.name)}
                      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-md px-2 py-1.5 text-left text-[14px] hover:bg-muted/50">
                      <span className="truncate text-foreground">{toTitleCase(st.name)}</span>
                      <span className="tabular-nums font-medium text-foreground">{st.count}</span>
                      <span className="col-span-2 h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span className="block h-full origin-left rounded-full bg-primary" style={{ transform: `scaleX(${st.count / data.states[0].count})` }} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {data.places.length > 0 && (
              <>
                <p className="mb-2 mt-5 text-[12.5px] font-medium uppercase tracking-wide text-muted-foreground">Top cities</p>
                <div className="flex flex-wrap gap-1.5">
                  {data.places.slice(0, 10).map((c) => (
                    <button type="button" key={`${c.city}|${c.state}`} onClick={() => pickCity(c.city, c.state)}
                      className="rounded-full border border-border px-2.5 py-1 text-[12.5px] text-foreground hover:bg-muted/50">
                      {toTitleCase(c.city)} <span className="tabular-nums text-muted-foreground">{c.count}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          )}
        </div>
      </section>

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card title="Where they work now" note={data.employers.length > 0 ? "Click an employer to see those candidates." : undefined}>
        {data.employers.length === 0 ? <Empty>No current employer is listed on these profiles.</Empty> : (
          <ul className="space-y-1">
            {data.employers.map((e) => (
              <li key={e.name}>
                <button type="button" onClick={() => onFilter({ kind: "employer", employer: e.name, label: `At ${toTitleCase(e.name)}` })}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-[14px] hover:bg-muted/50">
                  <OrgLogo name={e.name} className="h-7 w-7" />
                  <span className="min-w-0 flex-1 truncate text-foreground">{toTitleCase(e.name)}</span>
                  <span className="tabular-nums font-medium text-foreground">{e.count}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="How candidates meet your ranking" note={coverageRows.length > 0 ? "Click a bar to see those candidates." : undefined}>
        {coverageRows.length === 0 ? (
          <div>
            <Empty>Add what matters most to you, like fellowship training or years in practice, and this shows how many candidates have each one.</Empty>
            {addButton}
          </div>
        ) : (
          <div style={{ height: Math.max(160, 48 * coverageRows.length + 64) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={coverageRows} layout="vertical" margin={{ left: 0, right: 8, top: 0, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke="hsl(var(--border))" />
                <XAxis type="number" allowDecimals={false} domain={[0, "dataMax"]} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 13, fill: "hsl(var(--foreground))" }} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} formatter={(v: number, key: string) => [v, VERDICT_LABEL[key as CriterionVerdict] ?? key]} />
                <Legend formatter={(key: string) => <span style={{ color: "hsl(var(--foreground))" }}>{VERDICT_LABEL[key as CriterionVerdict] ?? key}</span>} wrapperStyle={{ fontSize: 13 }} />
                {VERDICTS.map((v) => (
                  <Bar key={v} dataKey={v} name={v} stackId="s" fill={VERDICT_FILL[v]} stroke={v === "not_met" ? "#BCC6D3" : undefined} isAnimationActive={false} cursor="pointer"
                    onClick={(d: { payload?: { id: string; name: string } }) => d?.payload && onFilter({ kind: "criterion", id: d.payload.id, status: v, label: `${VERDICT_LABEL[v]} on ${d.payload.name}` })} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card
        title={data.match_basis === "criteria" ? "Match to your ranking" : "How well they fit your search"}
        note={data.match_basis === "fit" ? "Each candidate's fit score from reading their profile. Add ranking criteria to score them on your own priorities." : undefined}
      >
        {!data.match ? <Empty>No scores yet for these candidates.</Empty> : (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.match} margin={{ left: -16, right: 8 }}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="bucket" tick={{ fontSize: 12, fill: "hsl(var(--foreground))" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} formatter={(v: number) => [v, "Candidates"]} />
                <Bar dataKey="count" fill={CATEGORY_FILL} isAnimationActive={false} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card title="Practice type">
        {employerTotal === 0 ? <Empty>No candidates to show.</Empty> : (
          <CountList empty="" items={[
            { name: "Private practice", count: data.employer.private_practice },
            { name: "Hospital or health system", count: data.employer.hospital_employed },
            { name: "Not listed", count: data.employer.unknown },
          ]} />
        )}
      </Card>

      {data.subspecialty && (
        <Card title={`${data.subspecialty.label} experience`} note="Where each candidate's profile shows it.">
          <CountList empty="" items={[
            { name: "In their title, fellowship or role", count: data.subspecialty.rule },
            { name: "Elsewhere in their profile", count: data.subspecialty.grader },
            { name: "Matched the search, few details listed", count: data.subspecialty.none },
          ]} />
        </Card>
      )}

      <Card title="Years in practice" note={data.years_unknown > 0 && data.years.some((b) => b.count > 0) ? `Not listed for ${data.years_unknown} ${data.years_unknown === 1 ? "candidate" : "candidates"}.` : undefined}>
        {data.years.every((b) => b.count === 0) ? <Empty>Not listed on these profiles.</Empty> : (
          <CountList empty="" items={data.years.map((b) => ({ name: `${b.bucket} years`, count: b.count }))} />
        )}
      </Card>


      <Card title="Where they trained" note="Residency and fellowship programs.">
        <CountList items={data.training.map((c) => ({ name: toTitleCase(c.name), count: c.count }))} empty="No residency or fellowship is listed on these profiles." />
      </Card>

      {data.military && (
        <Card title="Military service">
          <CountList empty="" items={data.military.map((m) => ({ name: MILITARY_LABEL[m.affiliation] ?? toTitleCase(m.affiliation), count: m.count }))} />
        </Card>
      )}
    </div>
    </div>
  );
}
