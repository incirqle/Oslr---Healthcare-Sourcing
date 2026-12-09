import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAgents, useAgentsEnabled } from "@/hooks/useAgents";
import { FaceStack } from "@/components/agents/AgentTile";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/hooks/useCompany";
import { useCreditBalance } from "@/hooks/useContactEnrich";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FolderKanban, Search, Zap, ArrowRight, ArrowUpRight, Bot } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { ActiveAgentsStrip } from "@/components/agents/ActiveAgentsStrip";
import { useAuth } from "@/hooks/useAuth";
import { useOnboarding } from "@/hooks/useOnboarding";
import { useDashboardStats } from "@/hooks/useDashboardStats";
import { SuccessBanner } from "@/components/onboarding/SuccessBanner";
import { supabase } from "@/integrations/supabase/client";
import { fetchSearchUsage } from "@/lib/search-meter";
import { FirstRunGuide, STARTER_PROMPTS } from "@/components/dashboard/FirstRunGuide";

function metric(value: number) {
  return value === 0 ? "-" : value.toLocaleString();
}

function timeAgo(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

function TileHead({ icon: Icon, title, sub, to }: { icon: typeof Search; title: string; sub: string; to: string }) {
  return (
    <Link to={to} className="group flex items-start gap-3">
      <span className="hero-glass flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"><Icon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[18px] font-semibold tracking-tight">{title}</span>
        <span className="hero-muted block text-[13px]">{sub}</span>
      </span>
      <ArrowUpRight className="hero-muted h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
    </Link>
  );
}

export default function Dashboard() {
  const { companyId } = useCompany();
  const credits = useCreditBalance(companyId);
  const { user } = useAuth();
  const rawName = (user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split("@")[0] || "there") as string;
  const firstName = rawName.split(/[ .]/)[0].replace(/^./, (c) => c.toUpperCase());
  const { isFullyComplete, state } = useOnboarding();
  const { data: stats } = useDashboardStats();
  // Same counter the search limit uses, so both pages always agree.
  const { data: usage } = useQuery({ queryKey: ["search_usage", user?.id], enabled: !!user, queryFn: fetchSearchUsage });
  const showBanner = isFullyComplete && !state?.success_banner_dismissed;

  const { data: recent } = useQuery({
    queryKey: ["dashboard_recent", companyId, user?.id],
    enabled: !!companyId && !!user,
    queryFn: async () => {
      if (!user || !companyId) return { searches: [], projects: [] };
      const [searches, projects] = await Promise.all([
        supabase
          .from("search_history")
          .select("id, query_text, result_count, created_at, search_params")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("projects")
          .select("id, name, role_title, location, updated_at")
          .eq("company_id", companyId)
          .order("updated_at", { ascending: false })
          .limit(5),
      ]);
      return { searches: searches.data ?? [], projects: projects.data ?? [] };
    },
  });

  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { data: agentsOn } = useAgentsEnabled();
  const { data: agents = [] } = useAgents(!!agentsOn);
  const waiting = agents.reduce((n, a) => n + (a.stats?.waiting ?? 0), 0);
  const readyAgents = agents.filter((a) => (a.stats?.waiting ?? 0) > 0).length;
  const faces = agents.flatMap((a) => a.preview?.faces ?? []).slice(0, 5);
  const orbitFaces = agents.flatMap((a) => a.preview?.faces ?? []).slice(5, 10).concat(agents.flatMap((a) => a.preview?.faces ?? [])).slice(0, 5);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const projectCount = stats?.projects.total ?? 0;
  const isNew = !!recent && !recent.searches.length && !recent.projects.length;
  const [guideHidden, setGuideHidden] = useState(() => typeof window !== "undefined" && localStorage.getItem("oslr_guide_hidden") === "1");

  return (
    <AppLayout>
      <div className="space-y-8">
        <div className="rise flex flex-wrap items-end justify-between gap-4 pt-4">
          <div>
            <p className="text-[14px] text-muted-foreground">{today}</p>
            <h1 className="mt-1 font-display text-4xl font-bold tracking-tight text-foreground">{isNew ? <>Welcome to Oslr, {firstName}.</> : <>{greet}, {firstName}.</>}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/settings?tab=billing" className="press inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[13px] text-muted-foreground tabular-nums hover:text-foreground">
              <Zap className="h-3.5 w-3.5" />{credits === null ? "-" : credits.toLocaleString()} credits
            </Link>
            {waiting > 0 && (
              <Link to="/agents" className="press tint-mint inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[14px] font-semibold tabular-nums">
                <span className="agent-spark h-2 w-2 rounded-full bg-current" />{waiting} clinicians to review <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-3">
          <div className="hero-panel rise flex flex-col gap-5 rounded-3xl p-6" style={{ ["--i" as string]: 1 }}>
            <TileHead icon={Search} title="Talent Search" sub="Doctors, nurses and allied health" to="/search" />
            <div className="flex flex-wrap gap-2">
              {STARTER_PROMPTS.slice(0, 3).map((p) => (
                <Link key={p} to={`/search?q=${encodeURIComponent(p)}`} className="press hero-glass rounded-full px-3 py-1 text-[12px] hover:bg-background/10">{p}</Link>
              ))}
            </div>
            <form className="hero-glass mt-auto flex items-center gap-2 rounded-xl px-3" onSubmit={(e) => { e.preventDefault(); navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : "/search"); }}>
              <Search className="hero-muted h-4 w-4 shrink-0" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Describe the clinician you want…" aria-label="Search clinicians"
                className="h-11 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[hsl(var(--hero-foreground)/0.5)]" />
              <button type="submit" aria-label="Search" className="press"><ArrowRight className="h-4 w-4" /></button>
            </form>
          </div>

          <div className="hero-panel rise flex flex-col gap-5 rounded-3xl p-6" style={{ ["--i" as string]: 2 }}>
            <TileHead icon={Bot} title="Agents" sub="New clinicians every morning" to="/agents" />
            <FaceStack faces={faces} extra={Math.max(0, waiting - faces.length)} size="h-10 w-10" ring="hero-ring" />
            <Link to="/agents" className="press hero-glass mt-auto flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-[14px]">
              <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-primary" />
                {agentsOn ? (waiting > 0 ? `${waiting} people to review across ${readyAgents} ${readyAgents === 1 ? "agent" : "agents"}` : "Start an agent for any role") : "Meet Agents"}
              </span><ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="hero-panel rise flex flex-col gap-5 rounded-3xl p-6" style={{ ["--i" as string]: 3 }}>
            <TileHead icon={FolderKanban} title="Projects" sub="Every role and who you saved" to="/projects" />
            <div className="relative mx-auto h-24 w-44">
              <div className="absolute inset-0 rounded-full border border-[hsl(var(--hero-foreground)/0.15)]" />
              <div className="absolute inset-5 rounded-full border border-[hsl(var(--hero-foreground)/0.1)]" />
              <span className="agent-spark absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary shadow-[0_0_24px_hsl(var(--primary))]" />
              {orbitFaces.map((f, i) => {
                const ang = (i / Math.max(1, orbitFaces.length)) * Math.PI * 2 - Math.PI / 2;
                return <img key={i} src={f.pic} alt="" className="hero-ring absolute h-8 w-8 rounded-full object-cover" style={{ left: `calc(50% + ${Math.cos(ang) * 76}px - 16px)`, top: `calc(50% + ${Math.sin(ang) * 40}px - 16px)` }} />;
              })}
            </div>
            <Link to="/projects" className="press hero-glass mt-auto flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-[14px]">
              <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-primary" />{projectCount > 0 ? `Open your ${projectCount} ${projectCount === 1 ? "project" : "projects"}` : "Create your first project"}</span><ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        <ActiveAgentsStrip />

        {(isNew || !guideHidden) && (
          <div className="relative">
            {!isNew && (
              <Button variant="ghost" size="sm"
                onClick={() => { localStorage.setItem("oslr_guide_hidden", "1"); setGuideHidden(true); }}
                className="absolute right-0 top-0 z-10 text-foreground hover:bg-primary/15"
              >
                Hide guide
              </Button>
            )}
            <FirstRunGuide />
          </div>
        )}
        {showBanner && <SuccessBanner />}

        <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
          <Card className="rise rounded-2xl border-border/60 shadow-none">
            <CardHeader>
              <CardTitle className="text-xl font-semibold font-display text-foreground">Recent Searches</CardTitle>
            </CardHeader>
            <CardContent>
              {!recent?.searches.length ? (
                <div className="py-4">
                  <p className="text-sm text-muted-foreground">No searches yet. Try one of these:</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {STARTER_PROMPTS.map((q) => (
                      <Button key={q} asChild variant="outline" className="h-auto whitespace-normal border-primary/40 bg-primary/10 text-foreground hover:bg-primary/20">
                        <Link to={`/search?q=${encodeURIComponent(q)}`}>{q}</Link>
                      </Button>
                    ))}
                  </div>
                </div>
              ) : (
                <ul className="divide-y divide-border/60">
                  {recent.searches.map((s) => {
                    const pid = (s.search_params as Record<string, unknown> | null)?.project_id as string | undefined;
                    const href = pid ? `/projects/${pid}/search?q=${encodeURIComponent(s.query_text)}` : "/projects";
                    return (
                      <li key={s.id}>
                        <Link to={href} className="flex items-center justify-between gap-3 py-2.5 group">
                          <span className="min-w-0 truncate text-sm text-foreground group-hover:underline">{s.query_text}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {s.result_count ?? 0} results · {timeAgo(s.created_at)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card className="rise rounded-2xl border-border/60 shadow-none">
            <CardHeader>
              <CardTitle className="text-xl font-semibold font-display text-foreground">Your Projects</CardTitle>
            </CardHeader>
            <CardContent>
              {!recent?.projects.length ? (
                <div className="py-6 text-center">
                  <p className="text-sm text-muted-foreground">No projects yet. A project holds one role and everyone you save for it.</p>
                  <Button asChild variant="outline" className="mt-3 border-primary/40 text-foreground">
                    <Link to="/projects"><FolderKanban className="h-4 w-4 mr-2" /> Create project</Link>
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-border/60">
                  {recent.projects.map((p) => (
                    <li key={p.id}>
                      <Link to={`/projects/${p.id}`} className="flex items-center justify-between gap-3 py-2.5 group">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground group-hover:underline">{p.name}</p>
                          {(p.role_title || p.location) && (
                            <p className="truncate text-xs text-muted-foreground">{[p.role_title, p.location].filter(Boolean).join(" · ")}</p>
                          )}
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-foreground" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
