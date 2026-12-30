import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, Download, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OrgLogo, faviconUrl } from "@/components/search/Avatars";
import { fmtMonth } from "@/components/company-intel/brief-utils";
import { useDeleteFlowReport, useFlowReport, useRefreshFlowReport } from "@/hooks/useTalentFlow";
import { FacilityLogo, Panel, RankList, Segmented, Stat } from "@/components/talent-flow/parts";
import { FlowChart } from "@/components/talent-flow/FlowChart";
import { BandChart, MixRing, TimelineChart } from "@/components/talent-flow/Charts";
import { PeopleDrawer, PersonRow, type Dir, type Selection } from "@/components/talent-flow/PeopleDrawer";
import { downloadFlowCsv, downloadFlowPdf } from "@/lib/talent-flow-export";
import {
  FLOW_RULES, RANGES, facilityHref, fmtTenure, fromTraining, inBucket, joinedOn, kindMix, kindOf, leftOn, moveOf, pct, peopleAt, periodLabel, pipelineRows, places, rangeOf,
  sliceFlow, specialtyMix, stageMix, tenureSpread, timeline, trainingStage, yearsOf,
  type Bucket, type FlowPerson, type Period, type PlaceNode, type Side,
} from "@/lib/talent-flow";
import { cn } from "@/lib/utils";

type Source = "all" | "employer" | "training";
type StageFilter = "all" | "Fellowship" | "Residency";
type Tab = "joined" | "left" | "alumni" | "internal";
const CHART_ROWS = 7;
const LIST_ROWS = 8;

const logoFor = (n: PlaceNode) => <OrgLogo name={n.name} src={n.logo} fallbackSrc={faviconUrl(n.domain)} className="h-8 w-8 rounded-lg" textClassName="text-[10.5px]" />;
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export default function TalentFlowReport() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: report, isLoading, error } = useFlowReport(id);
  const del = useDeleteFlowReport();
  const refresh = useRefreshFlowReport();
  const [confirm, setConfirm] = useState(false);
  const [selection, setSelection] = useState<(Selection & { key?: string }) | null>(null);
  const [tab, setTab] = useState<Tab>("joined");
  const [stage, setStage] = useState<StageFilter>("all");
  const [more, setMore] = useState<Record<string, boolean>>({});

  const patch = (changes: Record<string, string | null>) => {
    setSelection(null);
    setParams((prev) => { const n = new URLSearchParams(prev); for (const [k, v] of Object.entries(changes)) { if (v === null) n.delete(k); else n.set(k, v); } return n; }, { replace: true });
  };

  const years = useMemo(() => (report ? yearsOf(report.data) : []), [report]);
  const yearParam = (key: string, fallback: number) => { const n = Number(params.get(key)); return years.includes(n) ? n : fallback; };
  const byYear = params.has("from") && years.length > 0;
  const yFrom = byYear ? yearParam("from", years[0]) : 0;
  const yTo = byYear ? Math.max(yFrom, yearParam("to", years[years.length - 1])) : 0;
  const range = rangeOf(params.get("range"));
  const months = range.months;
  const period: Period = useMemo(() => (byYear ? { kind: "years", from: yFrom, to: yTo } : { kind: "rolling", months }), [byYear, yFrom, yTo, months]);
  const source = (["employer", "training"].includes(params.get("source") ?? "") ? params.get("source") : "all") as Source;

  const view = useMemo(() => {
    if (!report) return null;
    const { hires, internal, departures, alumni } = sliceFlow(report.data, period);
    const trained = fromTraining(hires);
    const experienced = hires.filter((p) => kindOf(p, "from") === "employer");
    const pool = source === "all" ? hires : source === "training" ? trained : experienced;
    return {
      hires, internal, departures, alumni, trained, experienced, pool,
      alumniTo: places(alumni, "to", ["employer", "training"]),
      offDirectory: hires.filter((p) => p.listed === false),
      outside: hires.filter((p) => moveOf(p) === "external"),
      home: hires.filter((p) => moveOf(p) === "homegrown"),
      chartFrom: pipelineRows(pool, "from", CHART_ROWS), chartTo: pipelineRows(departures, "to", CHART_ROWS),
      employers: places(experienced, "from"),
      destinations: places(departures, "to", ["employer", "training"]),
      top: places(hires, "from").filter((n) => n.kind !== "other")[0] ?? null,
      rows: timeline(report.data, period),
      tenure: tenureSpread(departures),
      mixIn: kindMix(hires, "from"),
      specialties: specialtyMix(hires), focus: specialtyMix(hires, 8, "subspecialty"),
    };
  }, [report, period, source]);

  if (isLoading) return <AppLayout><div className="mx-auto max-w-6xl space-y-4"><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-[420px] rounded-2xl" /></div></AppLayout>;
  if (error || !report || !view) {
    return <AppLayout><div className="mx-auto max-w-md py-24 text-center"><p className="font-display text-[18px] font-semibold text-foreground">{error ? "This report didn't load" : "Report not found"}</p><p className="mt-1.5 text-[14px] text-muted-foreground">{error ? "Refresh the page to try again." : "It may have been deleted by someone in your workspace."}</p><Link to="/talent-flow" className="mt-4 inline-block text-[14px] font-medium text-foreground underline underline-offset-4">Back to Talent Flow</Link></div></AppLayout>;
  }

  const d = report.data;
  const fac = report.facility;
  const facility = report.facility_name;
  const when = periodLabel(period);
  const inWhen = `in ${when}`;
  const grain = Math.max(0, ...view.rows.map((r) => r.to - r.from));
  const net = view.hires.length - view.departures.length;
  const outdated = (d.rules ?? 1) < FLOW_RULES;

  const open = (s: Selection & { key?: string }) => setSelection(s);
  const openNode = (n: PlaceNode, side: Side, list: FlowPerson[]) => {
    const group = n.special === "rest" || n.special === "other";
    open({
      key: n.key,
      dir: side === "from" ? "joined" : "left",
      people: peopleAt(list, side, n),
      byPlace: group,
      title: n.special === "home" ? `Trained at ${facility}, then stayed on`
        : n.special === "other" ? (side === "from" ? "Came from outside clinical work" : "Left clinical work")
        : n.special === "rest" ? (side === "from" ? `Came from ${n.name}` : `Went to ${n.name}`)
        : n.special === "unlisted" ? n.name
        : side === "from" ? `Came from ${n.name}` : `Went to ${n.name}`,
      note: n.special === "home" ? "Residents and fellows who took a staff role here when training ended."
        : n.special === "unlisted" ? (side === "from" ? "Their profile shows no job before this one." : "Their profile shows no job after this one.")
        : group ? "Listed under each place." : undefined,
    });
  };
  const nodePicker = (nodes: PlaceNode[], side: Side, list: FlowPerson[]) => (key: string | null) => { const n = nodes.find((x) => x.key === key); if (n) openNode(n, side, list); };
  const openBar = (b: Bucket, dir: Dir) => open({ dir, people: inBucket(dir === "joined" ? view.hires : view.departures, dir === "joined" ? joinedOn : leftOn, b), title: `${dir === "joined" ? "Joined" : "Left"} in ${b.label}` });
  const KIND_TITLE: Record<string, string> = { employer: "Hired from health systems and practices", training: "Hired straight from training", other: "Hired from outside clinical work", unlisted: "No previous employer listed" };
  const openKind = (key: string) => open({ dir: "joined", byPlace: key !== "unlisted", people: view.hires.filter((p) => kindOf(p, "from") === key), title: KIND_TITLE[key] ?? "Joined", note: key === "unlisted" ? "Their profile shows no job before this one." : "Listed under each place." });

  const trainedShown = stage === "all" ? view.trained : view.trained.filter((p) => trainingStage(p.previous_title) === stage);
  const programs = places(trainedShown, "from");
  const stages = new Set(view.trained.map((p) => trainingStage(p.previous_title)));
  const capped = (d.hire_total_matched ?? 0) > d.hires_returned || (d.departure_total_matched ?? 0) > d.departures_returned;
  const ex = d.excluded;
  const skipped = [
    [outdated ? ex.hires.internal_move : 0, "people already on staff"],
    [ex.hires.side_role + ex.departures.side_role, "side roles"],
    [ex.hires.non_employee + ex.departures.non_employee, "students, interns and visitors"],
    [ex.hires.other_role + ex.departures.other_role, "people in other roles"],
    [(ex.hires.unverified ?? 0) + (ex.departures.unverified ?? 0), "profiles that name the facility but show no sign of working there"],
    [ex.departures.still_listed ?? 0, "people whose profile ended a title here but who are still on the directory"],
  ].filter(([n]) => (n as number) > 0).map(([n, l]) => `${n} ${l}`);
  const exportInput = { facility, label: report.label, period, data: d };

  const list = tab === "joined" ? view.hires : tab === "left" ? view.departures : tab === "alumni" ? view.alumni : view.internal;
  const dirCheck = d.directory ?? null;
  const dirHost = dirCheck?.source.split("/")[0] ?? "";
  const capList = (key: string, nodes: PlaceNode[]) => (more[key] ? nodes : nodes.slice(0, LIST_ROWS));
  const moreButton = (key: string, total: number, noun: string) => total > LIST_ROWS && (
    <button type="button" onClick={() => setMore((m) => ({ ...m, [key]: !m[key] }))} className="mt-2 w-full rounded-xl border border-border/70 py-2 text-[13px] font-medium text-foreground transition-[background-color,transform] duration-150 ease-out hover:bg-muted/60 active:scale-[0.99]">
      {more[key] ? "Show fewer" : `Show all ${total} ${noun}`}
    </button>
  );

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5">
        <Link to="/talent-flow" className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"><ArrowLeft className="h-4 w-4" />Talent Flow</Link>

        <header className="rise flex flex-wrap items-center gap-4 rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
          <FacilityLogo name={facility} logo={report.facility_logo_url} domain={report.facility_domain} size={56} />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Talent Flow report</p>
            <h1 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{facility}</h1>
            <p className="mt-0.5 text-[14px] text-muted-foreground"><span className="font-medium text-foreground">{report.label}</span> · read {fmtMonth(d.pulled_at)}{fac?.headcount?.total ? ` · ${fac.headcount.total.toLocaleString()} staff today` : ""}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={facilityHref({ name: facility, domain: report.facility_domain, id: report.facility_company_id })} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13.5px] font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97]"><Plus className="h-4 w-4" />Another role</Link>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-[13.5px] font-semibold text-primary-foreground transition-transform duration-150 active:scale-[0.97]"><Download className="h-4 w-4" />Export<ChevronDown className="h-3.5 w-3.5" /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onClick={() => downloadFlowPdf(exportInput)}>Meeting summary (PDF)</DropdownMenuItem>
                <DropdownMenuItem onClick={() => downloadFlowCsv(exportInput)}>Everyone who joined or left (spreadsheet)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button type="button" aria-label="Delete report" onClick={() => setConfirm(true)} className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground transition-[background-color,color,transform] duration-150 hover:bg-destructive/10 hover:text-destructive active:scale-[0.95]"><Trash2 className="h-4 w-4" /></button>
          </div>
        </header>

        {outdated && (
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-primary/40 bg-primary/10 p-5">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-foreground">This report can count more people now</p>
              <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted-foreground">It was read before Talent Flow found leavers who kept an old title on their profile, followed residents and fellows to where they went next, and checked everyone against the facility's own directory. Update it to read the profiles again.</p>
            </div>
            <button type="button" disabled={refresh.isPending} onClick={() => refresh.mutate(report, { onSuccess: () => toast.success("Report updated"), onError: (e) => toast.error(e instanceof Error ? e.message : "The update didn't finish. Try again.") })}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition-transform duration-150 ease-out active:scale-[0.97] disabled:opacity-60">
              {refresh.isPending ? <><Loader2 className="h-4 w-4 animate-spin" />Reading profiles…</> : <><RefreshCw className="h-4 w-4" />Update report</>}
            </button>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented label="Time range" value={byYear ? "years" : range.key}
              onChange={(v) => (v === "years" ? patch({ range: null, from: String(years[0]), to: String(years[years.length - 1]) }) : patch({ from: null, to: null, range: v === "5y" ? null : v }))}
              options={[...RANGES.map((r) => ({ value: r.key as string, label: r.label })), ...(years.length ? [{ value: "years", label: "By year" }] : [])]} />
            <p className="text-[13px] text-muted-foreground">{byYear ? `Calendar years. ${years[years.length - 1]} runs through ${fmtMonth(d.pulled_at)}, when this report was read.` : `Counted back from ${fmtMonth(d.pulled_at)}, when this report was read.`}</p>
          </div>
          {byYear && (
            <div className="flex flex-wrap items-center gap-2">
              {[{ label: "All years", from: years[0], to: years[years.length - 1] }, ...years.map((y) => ({ label: String(y), from: y, to: y }))].map((o) => {
                const on = yFrom === o.from && yTo === o.to;
                return (
                  <button key={o.label} type="button" aria-pressed={on} onClick={() => patch({ from: String(o.from), to: String(o.to) })}
                    className={cn("rounded-full border px-3.5 py-1.5 text-[13px] font-medium tabular-nums transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97]", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:border-primary/50")}>
                    {o.label}
                  </button>
                );
              })}
              <span className="ml-1 flex items-center gap-2 text-[13px] text-muted-foreground">
                or from
                <Select value={String(yFrom)} onValueChange={(v) => patch({ from: v, to: String(Math.max(Number(v), yTo)) })}>
                  <SelectTrigger aria-label="First year" className="h-8 w-[88px] rounded-full text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
                </Select>
                through
                <Select value={String(yTo)} onValueChange={(v) => patch({ to: v, from: String(Math.min(Number(v), yFrom)) })}>
                  <SelectTrigger aria-label="Last year" className="h-8 w-[88px] rounded-full text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
                </Select>
              </span>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat i={0} tone="in" label="Joined" value={view.hires.length} sub={`${inWhen}. See who`} onClick={() => open({ dir: "joined", people: view.hires, title: `Joined ${inWhen}` })} />
          <Stat i={1} tone="out" label="Left" value={view.departures.length} sub={view.tenure.median !== null ? `typical stay ${fmtTenure(view.tenure.median)}. See who` : `${inWhen}. See who`} onClick={() => open({ dir: "left", people: view.departures, title: `Left ${inWhen}` })} />
          <Stat i={2} label="Net change" value={`${net >= 0 ? "+" : "−"}${Math.abs(net)}`} sub="joined minus left" />
          <Stat i={3} label="Top feeder" value={<span className="block text-[19px] leading-tight">{view.top ? (view.top.special === "home" ? "Its own training programs" : view.top.name) : "–"}</span>}
            sub={view.top ? `${view.top.count} ${view.top.count === 1 ? "hire" : "hires"}, ${pct(view.top.count, view.hires.length)}% of everyone who joined` : "No previous employers listed"}
            onClick={view.top ? () => openNode(view.top!, "from", view.hires) : undefined} />
        </div>

        <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm">
          <p className="mb-3 px-1 text-[13.5px] text-muted-foreground">How the <span className="font-semibold text-foreground">{view.hires.length}</span> who joined got here</p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {([
              { label: "Hired from outside", list: view.outside, hint: "Came from another employer or program", counted: true, title: "Hired from outside" },
              { label: "Trained here, stayed on", list: view.home, hint: "Fellows and residents who took a staff role", counted: true, title: `Trained at ${facility}, then stayed on` },
              { label: "Changed title here", list: view.internal, hint: "Already on staff. Not counted as joined", counted: false, title: "Changed title here" },
            ]).map((c) => (
              <button key={c.label} type="button" disabled={!c.list.length}
                onClick={() => open({ dir: "joined", people: c.list, title: c.title, note: c.counted ? undefined : "Promotions and new titles for people already on staff. They are not in the joined count." })}
                className={cn("flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-[border-color,background-color,transform] duration-150 ease-out enabled:hover:border-primary/50 enabled:active:scale-[0.98] disabled:opacity-55", c.counted ? "border-border/70 bg-background" : "border-dashed border-border bg-transparent")}>
                <span className="font-display text-[24px] font-semibold leading-none tabular-nums text-foreground">{c.list.length}</span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold text-foreground">{c.label}</span>
                  <span className="block text-[12.5px] leading-snug text-muted-foreground">{c.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm">
          <p className="mb-3 px-1 text-[13.5px] text-muted-foreground">Who moved on from here</p>
          <div className={cn("grid gap-2.5", dirCheck ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
            {([
              { label: "Left a staff role", list: view.departures, dir: "left" as const, hint: "Ended the job here and work elsewhere now", counted: true, title: `Left ${inWhen}`, note: undefined as string | undefined },
              { label: "Finished training, moved on", list: view.alumni, dir: "left" as const, hint: "Residents and fellows. Not counted as left", counted: false, title: `Finished training at ${facility}, then went elsewhere`, note: "Residents and fellows whose training here ended and who took their next job somewhere else. They are not in the left count." },
              ...(dirCheck ? [{ label: "Joined, not on the directory", list: view.offDirectory, dir: "joined" as const, hint: `Profile says they work here; ${dirHost} doesn't list them`, counted: false, title: "Joined, but not on the directory today", note: `Their profile names a job here, but ${dirHost} does not list them today. They may have left without saying so, or not be listed yet. They are still in the joined count.` }] : []),
            ]).map((c) => (
              <button key={c.label} type="button" disabled={!c.list.length} onClick={() => open({ dir: c.dir, people: c.list, title: c.title, note: c.note, byPlace: c.label.startsWith("Finished") })}
                className={cn("flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-[border-color,background-color,transform] duration-150 ease-out enabled:hover:border-primary/50 enabled:active:scale-[0.98] disabled:opacity-55", c.counted ? "border-border/70 bg-background" : "border-dashed border-border bg-transparent")}>
                <span className="font-display text-[24px] font-semibold leading-none tabular-nums text-foreground">{c.list.length}</span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold text-foreground">{c.label}</span>
                  <span className="block text-[12.5px] leading-snug text-muted-foreground">{c.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <Panel
          title="Talent pipeline"
          hint={source === "all" ? "Every person who joined or left is in exactly one row. Choose a row to see who." : "Choose a row to see who."}
          action={<Segmented label="Feeder type" value={source} onChange={(v: Source) => patch({ source: v === "all" ? null : v })} options={[{ value: "all", label: "All", count: view.hires.length }, { value: "employer", label: "Employers", count: view.experienced.length }, { value: "training", label: "Training", count: view.trained.length }]} />}
        >
          {view.chartFrom.length + view.chartTo.length === 0 ? (
            <p className="py-14 text-center text-[14px] text-muted-foreground">Nobody joined or left {inWhen}. Try a longer range.</p>
          ) : (
            <>
              <div className="hidden md:block">
                <FlowChart name={facility} logo={report.facility_logo_url} domain={report.facility_domain} from={view.chartFrom} to={view.chartTo} joined={view.pool.length} left={view.departures.length} picked={selection?.key ?? null}
                  onPick={(key) => (key?.startsWith("from:") ? nodePicker(view.chartFrom, "from", view.pool)(key) : nodePicker(view.chartTo, "to", view.departures)(key))} />
              </div>
              <div className="grid gap-5 md:hidden">
                <div><p className="mb-1 text-[13px] font-semibold text-foreground">Came from</p><RankList tone="in" rows={view.chartFrom.map((n) => ({ key: n.key, name: n.name, count: n.count }))} empty="Nobody in this range." onPick={nodePicker(view.chartFrom, "from", view.pool)} /></div>
                <div><p className="mb-1 text-[13px] font-semibold text-foreground">Went to</p><RankList tone="out" rows={view.chartTo.map((n) => ({ key: n.key, name: n.name, count: n.count }))} empty="Nobody in this range." onPick={nodePicker(view.chartTo, "to", view.departures)} /></div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-5 rounded-full bg-primary" />Joined from</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-5 rounded-full bg-[hsl(var(--flow-out))]" />Left for</span>
              </div>
            </>
          )}
        </Panel>

        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <Panel title="Joined and left over time" hint={`${grain >= 4 ? "By year" : grain >= 1 ? "By quarter" : "By month"}. Joined above the line, left below. Choose a bar to see who.`}>
            <TimelineChart rows={view.rows} onPick={openBar} />
          </Panel>
          <Panel title="Where hires come from" hint="Everyone who joined, split by where they were before. Choose a row to see who.">
            <MixRing rows={view.mixIn} tone="in" onPick={openKind} />
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Health systems and practices" hint={`${people(view.experienced.length)} hired with experience, from ${view.employers.length} ${view.employers.length === 1 ? "place" : "places"}.`}>
            <RankList tone="in" rows={capList("employers", view.employers).map((n) => ({ key: n.key, name: n.name, count: n.count, logo: logoFor(n) }))} empty="No experienced hires with a listed employer in this range." onPick={nodePicker(view.employers, "from", view.experienced)} picked={selection?.key} />
            {moreButton("employers", view.employers.length, "places")}
          </Panel>
          <Panel
            title="Training programs"
            hint={`${people(view.trained.length)} hired straight from residency or fellowship, from ${places(view.trained, "from").length} ${places(view.trained, "from").length === 1 ? "program" : "programs"}.`}
            action={stages.has("Fellowship") && stages.has("Residency") ? <Segmented<StageFilter> label="Training stage" value={stage} onChange={setStage} options={[{ value: "all", label: "All" }, { value: "Fellowship", label: "Fellowship" }, { value: "Residency", label: "Residency" }]} /> : undefined}
          >
            <RankList tone="in"
              rows={capList("programs", programs).map((n) => ({ key: n.key, name: n.special === "home" ? `${n.name} (trained here)` : n.name, count: n.count, logo: logoFor(n), sub: stageMix(peopleAt(trainedShown, "from", n)) }))}
              empty="Nobody joined straight from training in this range." onPick={nodePicker(programs, "from", trainedShown)} picked={selection?.key} />
            {moreButton("programs", programs.length, "programs")}
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Where people went" hint="With how long, on average, they stayed here first.">
            <RankList tone="out" rows={capList("destinations", view.destinations).map((n) => ({ key: n.key, name: n.name, count: n.count, logo: logoFor(n), sub: n.avgTenure !== null ? `Stayed ${fmtTenure(n.avgTenure)} on average` : n.kind === "training" ? "Went into training" : undefined }))} empty="Nobody who left lists a new employer in this range." onPick={nodePicker(view.destinations, "to", view.departures)} picked={selection?.key} />
            {moreButton("destinations", view.destinations.length, "places")}
          </Panel>
          <div className="space-y-4">
            <Panel title="How long people stayed before leaving" hint={view.tenure.known ? `Typical stay ${fmtTenure(view.tenure.median)}, from ${view.tenure.known} of ${view.departures.length} who left.` : undefined}>
              {view.tenure.known ? <BandChart rows={view.tenure.rows} onPick={(i) => open({ dir: "left", people: view.tenure.rows[i].people, title: `Stayed ${view.tenure.rows[i].label.toLowerCase()}, then left` })} /> : <p className="py-8 text-center text-[13px] text-muted-foreground">No start dates on record for the people who left in this range.</p>}
              {view.tenure.unknown.length > 0 && (
                <button type="button" onClick={() => open({ dir: "left", people: view.tenure.unknown, title: "Left, start date not on record", note: "Their profile doesn't say when they started here, so they are not in the chart." })} className="mt-3 text-[13px] font-medium text-foreground underline decoration-border underline-offset-4 transition-colors duration-150 hover:decoration-foreground">
                  {people(view.tenure.unknown.length)} more left with no start date on record
                </button>
              )}
            </Panel>
            {view.specialties.length > 0 && (
              <Panel title="Specialties joining" hint="Named in the titles of people who joined.">
                <RankList tone="in" rows={view.specialties.map((x) => ({ key: x.label, name: x.label, count: x.count }))} empty="" onPick={(k) => open({ dir: "joined", people: view.hires.filter((p) => p.specialty === k), title: `${k}: joined ${inWhen}` })} />
                {view.focus.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
                    {view.focus.map((x) => (
                      <button key={x.label} type="button" onClick={() => open({ dir: "joined", people: view.hires.filter((p) => p.subspecialty === x.label), title: `${x.label}: joined ${inWhen}` })} className="rounded-full border border-border bg-background px-3 py-1 text-[12.5px] font-medium text-foreground transition-[border-color,transform] duration-150 ease-out hover:border-primary/60 active:scale-[0.97]">
                        {x.label} <span className="tabular-nums text-muted-foreground">{x.count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </Panel>
            )}
          </div>
        </div>

        {(view.alumni.length > 0 || d.directory !== undefined) && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Where residents and fellows went" hint={view.alumni.length ? `${people(view.alumni.length)} finished training here ${inWhen} and took their next job elsewhere.` : undefined}>
              <RankList tone="out" rows={capList("alumni", view.alumniTo).map((n) => ({ key: n.key, name: n.name, count: n.count, logo: logoFor(n), sub: n.kind === "training" ? "Went on to more training" : stageMix(peopleAt(view.alumni, "to", n)) }))} empty="Nobody who finished training here in this range lists where they went." onPick={nodePicker(view.alumniTo, "to", view.alumni)} picked={selection?.key} />
              {moreButton("alumni", view.alumniTo.length, "places")}
            </Panel>
            <Panel className="self-start" title="Checked against the facility's own directory" hint={dirCheck ? "Profiles say who worked here. The directory says who is here today." : undefined}>
              {dirCheck ? (
                <dl className="divide-y divide-border/60 text-[13.5px]">
                  {([
                    [dirCheck.listed.toLocaleString(), <>people listed today on <a href={dirCheck.url} target="_blank" rel="noreferrer" className="font-medium text-foreground underline decoration-border underline-offset-4 transition-colors duration-150 hover:decoration-foreground">{dirCheck.source}</a></>],
                    [`${view.hires.filter((p) => p.listed === true).length} of ${view.hires.filter((p) => p.listed !== undefined).length}`, `people who joined ${inWhen} are on it`],
                    [String(dirCheck.still_listed), "had ended a title here but are still listed, so they are not counted as left (whole report)"],
                    ...(dirCheck.found_left ? [[String(dirCheck.found_left), "left without closing the job out on their profile"] as [string, string]] : []),
                    [String(dirCheck.unverified), "profiles named the facility but showed no sign of working there, and were left out (whole report)"],
                  ] as [string, ReactNode][]).map(([n, label], i) => (
                    <div key={i} className="flex items-baseline gap-4 py-2.5">
                      <dt className="w-[76px] shrink-0 font-display text-[17px] font-semibold tabular-nums text-foreground">{n}</dt>
                      <dd className="min-w-0 leading-snug text-muted-foreground">{label}</dd>
                    </div>
                  ))}
                  <p className="pt-3 text-[12.5px] leading-relaxed text-muted-foreground">Read {fmtMonth(dirCheck.read_at)}. A directory shows today only, so it corrects the profiles and never adds a date of its own.</p>
                </dl>
              ) : (
                <p className="py-6 text-[13.5px] leading-relaxed text-muted-foreground">{d.directory === null ? "This facility has no public staff directory we could read, or it lists other roles than this one. The report rests on profiles alone." : "This report was read before the directory check existed."}</p>
              )}
            </Panel>
          </div>
        )}

        <Panel title="People" hint="Everyone in this report for the time range above."
          action={<Segmented<Tab> label="Direction" value={tab} onChange={setTab} options={[{ value: "joined", label: "Joined", count: view.hires.length }, { value: "left", label: "Left", count: view.departures.length }, ...(view.alumni.length ? [{ value: "alumni" as const, label: "Finished training", count: view.alumni.length }] : []), ...(view.internal.length ? [{ value: "internal" as const, label: "Changed title", count: view.internal.length }] : [])]} />}>
          {list.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-muted-foreground">Nobody in this range.</p>
          ) : (
            <ul className="grid gap-x-6 md:grid-cols-2">{list.map((p, i) => <PersonRow key={`${p.linkedin_profile_url ?? p.name}-${i}`} p={p} dir={tab === "left" || tab === "alumni" ? "left" : "joined"} />)}</ul>
          )}
        </Panel>

        <p className="px-1 text-[12.5px] leading-relaxed text-muted-foreground">
          Built from public professional profiles. Read {d.hires_returned} who started and {d.departures_returned} who ended a job here in this role.
          {d.matched_titles?.length ? ` Titles searched: ${d.matched_titles.join(", ")}.` : ""}
          {skipped.length > 0 && ` Left out: ${skipped.join(", ")}.`}
          {capped && ` This report holds the most recent ${d.hires_returned} joiners of ${d.hire_total_matched?.toLocaleString()} and ${d.departures_returned} leavers of ${d.departure_total_matched?.toLocaleString()} on record.`}
        </p>
      </div>

      <PeopleDrawer selection={selection} onClose={() => setSelection(null)} />

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this report?"
        description={`${facility}, ${report.label}. It is removed for everyone in your workspace.`}
        confirmLabel="Delete report"
        onConfirm={() => del.mutate(report.id, { onSuccess: () => { toast.success("Report deleted"); navigate("/talent-flow"); }, onError: () => toast.error("The report wasn't deleted. Try again.") })}
      />
    </AppLayout>
  );
}
