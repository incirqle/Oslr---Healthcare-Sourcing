import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChevronDown, Download, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OrgLogo, PersonAvatar, faviconUrl } from "@/components/search/Avatars";
import { LinkedInBadge } from "@/components/company-intel/LinkedInBadge";
import { fmtMonth } from "@/components/company-intel/brief-utils";
import { useDeleteFlowReport, useFlowReport } from "@/hooks/useTalentFlow";
import { FacilityLogo, Panel, RankList, Segmented, Stat } from "@/components/talent-flow/parts";
import { FlowChart } from "@/components/talent-flow/FlowChart";
import { BandChart, MixRing, TimelineChart } from "@/components/talent-flow/Charts";
import { downloadFlowCsv, downloadFlowPdf } from "@/lib/talent-flow-export";
import {
  RANGES, facilityHref, fmtTenure, joinedOn, kindMix, leftOn, pct, placeKey, placeName, places, rangeOf, sliceFlow, specialtyMix, tenureSpread, timeline, unlisted, withRest,
  type FlowPerson, type PlaceKind, type PlaceNode, type RangeKey, type Side,
} from "@/lib/talent-flow";
import { cn } from "@/lib/utils";

type Source = "all" | "employer" | "training";
const CHART_ROWS = 8;

const logoFor = (n: PlaceNode) => <OrgLogo name={n.name} src={n.logo} fallbackSrc={faviconUrl(n.domain)} className="h-8 w-8 rounded-lg" textClassName="text-[10.5px]" />;

export default function TalentFlowReport() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: report, isLoading, error } = useFlowReport(id);
  const del = useDeleteFlowReport();
  const [confirm, setConfirm] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [tab, setTab] = useState<"joined" | "left">("joined");

  const range = rangeOf(params.get("range"));
  const source = (["employer", "training"].includes(params.get("source") ?? "") ? params.get("source") : "all") as Source;
  const showOther = params.get("other") === "1";
  const set = (key: string, value: string | null) => setParams((prev) => { const n = new URLSearchParams(prev); if (value === null) n.delete(key); else n.set(key, value); return n; }, { replace: true });

  const view = useMemo(() => {
    if (!report) return null;
    const { hires, departures } = sliceFlow(report.data, range.months);
    const kinds: PlaceKind[] = source === "all" ? (showOther ? ["employer", "training", "other"] : ["employer", "training"]) : [source];
    const from = places(hires, "from", kinds), to = places(departures, "to", kinds);
    return {
      hires, departures, from, to,
      chartFrom: withRest(from, CHART_ROWS, "from"), chartTo: withRest(to, CHART_ROWS, "to"),
      employers: places(hires, "from", ["employer"]), training: places(hires, "from", ["training"]),
      hiddenFrom: places(hires, "from", ["other"]).reduce((n, x) => n + x.count, 0),
      hiddenTo: places(departures, "to", ["other"]).reduce((n, x) => n + x.count, 0),
      rows: timeline(report.data, range.months),
      tenure: tenureSpread(departures),
      mixIn: kindMix(hires, "from"), mixOut: kindMix(departures, "to"),
      specialties: specialtyMix(hires),
    };
  }, [report, range.months, source, showOther]);

  if (isLoading) return <AppLayout><div className="mx-auto max-w-6xl space-y-4"><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-[420px] rounded-2xl" /></div></AppLayout>;
  if (error || !report || !view) {
    return <AppLayout><div className="mx-auto max-w-md py-24 text-center"><p className="font-display text-[18px] font-semibold text-foreground">{error ? "This report didn't load" : "Report not found"}</p><p className="mt-1.5 text-[14px] text-muted-foreground">{error ? "Refresh the page to try again." : "It may have been deleted by someone in your workspace."}</p><Link to="/talent-flow" className="mt-4 inline-block text-[14px] font-medium text-foreground underline underline-offset-4">Back to Talent Flow</Link></div></AppLayout>;
  }

  const d = report.data;
  const fac = report.facility;
  const net = view.hires.length - view.departures.length;
  const top = view.employers[0] ?? view.training[0] ?? null;

  // The people list follows the picked place; picking a place also picks its side.
  const side: Side | null = picked ? (picked.startsWith("from:") ? "from" : "to") : null;
  const dir = side ? (side === "from" ? "joined" : "left") : tab;
  const pool = dir === "joined" ? view.hires : view.departures;
  const listSide: Side = dir === "joined" ? "from" : "to";
  const restKeys = new Set((dir === "joined" ? view.from : view.to).slice(CHART_ROWS - 1).map((n) => n.key));
  const people = !picked ? pool : pool.filter((p) => {
    const n = placeName(p, listSide);
    if (!n) return false;
    const k = `${listSide}:${placeKey(n)}`;
    return picked.endsWith(":__rest") ? restKeys.has(k) : k === picked;
  });
  const pickedName = picked ? (picked.endsWith(":__rest") ? "smaller places" : places(pool, listSide).find((n) => n.key === picked)?.name ?? null) : null;
  const pick = (key: string | null) => setPicked((cur) => (cur === key ? null : key));

  const capped = (d.hire_total_matched ?? 0) > d.hires_returned || (d.departure_total_matched ?? 0) > d.departures_returned;
  const ex = d.excluded;
  const skipped = [
    [ex.hires.internal_move + ex.departures.internal_move, "promotions and internal moves"],
    [ex.hires.side_role + ex.departures.side_role, "side roles"],
    [ex.hires.non_employee + ex.departures.non_employee, "students, interns and visitors"],
    [ex.hires.other_role + ex.departures.other_role, "people in other roles"],
  ].filter(([n]) => (n as number) > 0).map(([n, l]) => `${n} ${l}`);
  const exportInput = { facility: report.facility_name, label: report.label, rangeLabel: range.label, months: range.months, data: d };

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-5">
        <Link to="/talent-flow" className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"><ArrowLeft className="h-4 w-4" />Talent Flow</Link>

        <header className="rise flex flex-wrap items-center gap-4 rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
          <FacilityLogo name={report.facility_name} logo={report.facility_logo_url} domain={report.facility_domain} size={56} />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Talent Flow report</p>
            <h1 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-foreground">{report.facility_name}</h1>
            <p className="mt-0.5 text-[14px] text-muted-foreground"><span className="font-medium text-foreground">{report.label}</span> · saved {new Date(report.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}{fac?.headcount?.total ? ` · ${fac.headcount.total.toLocaleString()} staff today` : ""}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={facilityHref({ name: report.facility_name, domain: report.facility_domain, id: report.facility_company_id })} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13.5px] font-medium text-foreground transition-[background-color,transform] duration-150 hover:bg-muted active:scale-[0.97]"><Plus className="h-4 w-4" />Another role</Link>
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

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented label="Time range" value={range.key} onChange={(v: RangeKey) => { set("range", v === "5y" ? null : v); setPicked(null); }} options={RANGES.map((r) => ({ value: r.key, label: r.label }))} />
          <p className="text-[13px] text-muted-foreground">Counted back from {fmtMonth(d.pulled_at)}, when this report was pulled.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat i={0} tone="in" label="Joined" value={view.hires.length} sub={`in the last ${range.label}`} />
          <Stat i={1} tone="out" label="Left" value={view.departures.length} sub={view.tenure.median !== null ? `typical stay ${fmtTenure(view.tenure.median)}` : `in the last ${range.label}`} />
          <Stat i={2} label="Net change" value={`${net >= 0 ? "+" : "−"}${Math.abs(net)}`} sub="joined minus left" />
          <Stat i={3} label="Top feeder" value={<span className="block text-[19px] leading-tight">{top?.name ?? "–"}</span>} sub={top ? `${top.count} ${top.count === 1 ? "hire" : "hires"}, ${pct(top.count, view.hires.length)}% of everyone who joined` : "No previous employers listed"} />
        </div>

        <Panel
          title="Talent pipeline"
          hint="Where people came from, and where they went. Choose a place to see who."
          action={
            <div className="flex flex-wrap items-center gap-3">
              <Segmented label="Feeder type" value={source} onChange={(v: Source) => { set("source", v === "all" ? null : v); setPicked(null); }} options={[{ value: "all", label: "All" }, { value: "employer", label: "Employers" }, { value: "training", label: "Training" }]} />
              {source === "all" && view.hiddenFrom + view.hiddenTo > 0 && (
                <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  <Switch checked={showOther} onCheckedChange={(v) => { set("other", v ? "1" : null); setPicked(null); }} aria-label="Show places outside clinical work" />
                  Outside clinical work <span className="tabular-nums">({view.hiddenFrom + view.hiddenTo})</span>
                </label>
              )}
            </div>
          }
        >
          {view.chartFrom.length + view.chartTo.length === 0 ? (
            <p className="py-14 text-center text-[14px] text-muted-foreground">No moves to or from other places in this range. Try a longer range.</p>
          ) : (
            <>
              <div className="hidden md:block"><FlowChart name={report.facility_name} logo={report.facility_logo_url} domain={report.facility_domain} from={view.chartFrom} to={view.chartTo} joined={view.hires.length} left={view.departures.length} picked={picked} onPick={pick} /></div>
              <div className="grid gap-5 md:hidden">
                <div><p className="mb-1 text-[13px] font-semibold text-foreground">Came from</p><RankList tone="in" rows={view.chartFrom.map((n) => ({ key: n.key, name: n.name, count: n.count }))} empty="Nobody in this range." onPick={pick} picked={picked} /></div>
                <div><p className="mb-1 text-[13px] font-semibold text-foreground">Went to</p><RankList tone="out" rows={view.chartTo.map((n) => ({ key: n.key, name: n.name, count: n.count }))} empty="Nobody in this range." onPick={pick} picked={picked} /></div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-5 rounded-full bg-primary" />Joined from</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-5 rounded-full bg-[hsl(var(--flow-out))]" />Left for</span>
                {unlisted(view.hires, "from") > 0 && <span>{unlisted(view.hires, "from")} who joined list no previous employer.</span>}
                {unlisted(view.departures, "to") > 0 && <span>{unlisted(view.departures, "to")} who left list no new employer.</span>}
              </div>
            </>
          )}
        </Panel>

        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <Panel title="Joined and left over time" hint={range.months > 12 ? "By quarter. Joined above the line, left below." : "By month. Joined above the line, left below."}>
            <TimelineChart rows={view.rows} />
          </Panel>
          <Panel title="Where hires come from" hint="Split of everyone who joined in this range.">
            <MixRing rows={view.mixIn} tone="in" />
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Health systems and practices" hint="Experienced hires, by the employer they left.">
            <RankList tone="in" rows={view.employers.slice(0, 10).map((n) => ({ key: n.key, name: n.name, count: n.count, logo: logoFor(n) }))} empty="No experienced hires with a listed employer in this range." onPick={pick} picked={picked} />
          </Panel>
          <Panel title="Training programs" hint="Hires who came straight from residency or fellowship.">
            <RankList tone="in" rows={view.training.slice(0, 10).map((n) => ({ key: n.key, name: n.name, count: n.count, logo: logoFor(n) }))} empty="Nobody joined straight from training in this range." onPick={pick} picked={picked} />
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Where people went" hint="With how long, on average, they stayed here first.">
            <RankList tone="out" rows={places(view.departures, "to", ["employer", "training"]).slice(0, 10).map((n) => ({ key: n.key, name: n.name, count: n.count, logo: logoFor(n), sub: n.avgTenure !== null ? `Stayed ${fmtTenure(n.avgTenure)} on average` : n.kind === "training" ? "Went into training" : undefined }))} empty="Nobody who left lists a new employer in this range." onPick={pick} picked={picked} />
          </Panel>
          <div className="space-y-4">
            <Panel title="How long people stayed before leaving" hint={view.tenure.known ? `Typical stay ${fmtTenure(view.tenure.median)}, from ${view.tenure.known} of ${view.departures.length} who left${view.tenure.unknown ? `; ${view.tenure.unknown} list no start date` : ""}.` : undefined}>
              {view.tenure.known ? <BandChart rows={view.tenure.rows} /> : <p className="py-8 text-center text-[13px] text-muted-foreground">No start dates on record for the people who left in this range.</p>}
            </Panel>
            {view.specialties.length > 0 && (
              <Panel title="Specialties joining" hint="Named in the titles of people who joined.">
                <RankList tone="in" rows={view.specialties.map((x) => ({ key: x.label, name: x.label, count: x.count }))} empty="" />
              </Panel>
            )}
          </div>
        </div>

        <Panel
          title={pickedName ? `${dir === "joined" ? "Came from" : "Went to"} ${pickedName}` : "People"}
          hint={pickedName ? undefined : "Everyone behind the numbers above."}
          action={picked
            ? <button type="button" onClick={() => setPicked(null)} className="rounded-full border border-border px-3.5 py-1.5 text-[13px] font-medium text-foreground transition-colors duration-150 hover:bg-muted">Show everyone</button>
            : <Segmented<"joined" | "left"> label="Direction" value={tab} onChange={setTab} options={[{ value: "joined", label: "Joined", count: view.hires.length }, { value: "left", label: "Left", count: view.departures.length }]} />}
        >
          {people.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-muted-foreground">Nobody in this range.</p>
          ) : (
            <ul className="grid gap-x-6 md:grid-cols-2">{people.map((p, i) => <PersonRow key={`${p.linkedin_profile_url ?? p.name}-${i}`} p={p} dir={dir} />)}</ul>
          )}
        </Panel>

        <p className="px-1 text-[12.5px] leading-relaxed text-muted-foreground">
          Built from public professional profiles. Read {d.hires_returned} who started and {d.departures_returned} who ended a job here in this role.
          {skipped.length > 0 && ` Left out: ${skipped.join(", ")}.`}
          {capped && ` This report holds the most recent ${d.hires_returned} joiners of ${d.hire_total_matched?.toLocaleString()} and ${d.departures_returned} leavers of ${d.departure_total_matched?.toLocaleString()} on record.`}
        </p>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this report?"
        description={`${report.facility_name}, ${report.label}. It is removed for everyone in your workspace.`}
        confirmLabel="Delete report"
        onConfirm={() => del.mutate(report.id, { onSuccess: () => { toast.success("Report deleted"); navigate("/talent-flow"); }, onError: () => toast.error("The report wasn't deleted. Try again.") })}
      />
    </AppLayout>
  );
}

function PersonRow({ p, dir }: { p: FlowPerson; dir: "joined" | "left" }) {
  const role = dir === "joined" ? p.current_title : p.previous_title;
  const other = dir === "joined" ? p.previous_company : p.current_company;
  const otherRole = dir === "joined" ? p.previous_title : p.current_title;
  return (
    <li className="flex items-start gap-3 border-b border-border/60 py-3">
      <PersonAvatar name={p.name} src={p.profile_picture_url} className="mt-0.5 h-10 w-10" textClassName="text-[12px]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold text-foreground">{p.name}</span>
            <LinkedInBadge href={p.linkedin_profile_url} size={16} label={`${p.name} profile`} />
          </span>
          <span className="shrink-0 text-[12.5px] tabular-nums text-muted-foreground">{fmtMonth(dir === "joined" ? joinedOn(p) : leftOn(p))}</span>
        </div>
        <p className="text-[13px] leading-snug text-foreground/85">{role ?? "–"}</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
          {dir === "joined" ? (other ? `From ${other}` : "Previous employer not listed") : other ? `Now at ${other}` : "New employer not listed"}
          {other && otherRole ? ` · ${otherRole}` : ""}
          {dir === "left" && p.tenure_months !== null ? ` · stayed ${fmtTenure(p.tenure_months)}` : ""}
        </p>
      </div>
    </li>
  );
}
