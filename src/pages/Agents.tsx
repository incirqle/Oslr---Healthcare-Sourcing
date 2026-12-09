import { useState } from "react";
import { useParams } from "react-router-dom";
import { useProject } from "@/hooks/useProjects";
import { Loader2, Plus } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { useAgentMetering, useAgents, useAgentsEnabled } from "@/hooks/useAgents";
import { AgentsLocked, AgentSteps } from "@/components/agents/AgentsLocked";
import { AgentTile, FaceStack, NewAgentTile, agentPhase, type AgentPhase } from "@/components/agents/AgentTile";
import { Link } from "react-router-dom";
import { ArrowUpRight, Bot } from "lucide-react";
import { useCountUp } from "@/hooks/useCountUp";
import { AgentCountdown } from "@/components/agents/AgentCountdown";
import { AgentBriefDialog } from "@/components/agents/AgentBriefDialog";

const GROUPS: { key: AgentPhase; title: string; note: string }[] = [
  { key: "ready", title: "Ready for you", note: "New people waiting on your yes or no" },
  { key: "needs", title: "Needs you", note: "Paused until you take a look" },
  { key: "working", title: "Working", note: "Searching overnight for fresh matches" },
  { key: "done", title: "Done", note: "Everyone you saved stays saved" },
];

export default function Agents() {
  const { projectId } = useParams<{ projectId: string }>();
  const { data: project } = useProject(projectId ?? "");
  const { data: enabled, isLoading: el } = useAgentsEnabled();
  const { data: allAgents = [], isLoading } = useAgents(!!enabled);
  const agents = projectId ? allAgents.filter((agent) => agent.project_id === projectId) : allAgents;
  const [open, setOpen] = useState(false);
  const { data: metering } = useAgentMetering(!!enabled);
  const waiting = agents.reduce((n, a) => n + (a.stats?.waiting ?? 0), 0);
  const saved = agents.reduce((n, a) => n + (a.stats?.approved ?? 0), 0);
  const counts = { ready: 0, needs: 0, working: 0, done: 0 } as Record<AgentPhase, number>;
  agents.forEach((a) => { counts[agentPhase(a)]++; });
  const top = agents.filter((a) => (a.stats?.waiting ?? 0) > 0).sort((a, b) => (b.stats?.waiting ?? 0) - (a.stats?.waiting ?? 0))[0];
  const heroFaces = agents.flatMap((a) => a.preview?.faces ?? []).slice(0, 6);
  const waitingN = useCountUp(waiting);
  const next = agents.filter((a) => a.status === "sourcing" && a.next_run_at).map((a) => a.next_run_at as string).sort()[0] ?? null;

  return (
    <AppLayout>
      {el ? (
        <div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : !enabled ? (
        <AgentsLocked />
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-4xl font-bold tracking-tight">{projectId ? "Project agents" : "All agents"}{metering && !projectId && <span className="ml-3 align-middle rounded-full border agent-sheen-border agent-sheen px-2.5 py-0.5 text-[12px] font-medium text-foreground/80 tabular-nums">{metering.active}{metering.limit !== null ? ` / ${metering.limit}` : ""} active</span>}</h1>
              <p className="mt-1 text-[15px] text-muted-foreground">{projectId ? `Approved clinicians save to ${project?.name ?? "this project"}.` : "Across your workspace"}</p>
            </div>
            <Button onClick={() => setOpen(true)} className="press h-11 rounded-full px-5 shadow-[0_10px_30px_-12px_hsl(var(--primary)/0.7)]"><Plus className="mr-1.5 h-4 w-4" />Start a new agent</Button>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : agents.length > 0 ? (
            <>
            <div className="hero-panel rise grid gap-4 rounded-2xl p-5 sm:p-6 lg:grid-cols-[1.4fr_1fr]">
              <div className="flex flex-col justify-between gap-4">
                <p className="hero-muted flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.14em]"><Bot className="h-3.5 w-3.5" />Waiting for you</p>
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="font-display text-5xl font-bold leading-none tracking-tight tabular-nums">{waitingN}</span>
                  <span className="hero-muted text-[16px]">people across {counts.ready} {counts.ready === 1 ? "agent" : "agents"}</span>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <FaceStack faces={heroFaces} extra={Math.max(0, waiting - heroFaces.length)} size="h-9 w-9" ring="hero-ring" />
                  {top ? (
                    <Button asChild variant="secondary" className="hero-action h-11 max-w-full rounded-full px-5"><Link to={`/agents/${top.id}`}><span className="truncate">Review {top.name}</span><ArrowUpRight className="ml-1 h-4 w-4 shrink-0" /></Link></Button>
                  ) : next ? <div className="hero-muted text-[13px]"><AgentCountdown at={next} label="Next overnight search in" /></div>
                    : <p className="hero-muted text-[13px]">Review first matches to start nightly searches.</p>}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[["Saved so far", saved], ["Working", counts.working], ["Needs you", counts.needs], ["Done or paused", counts.done]].map(([l, v], i) => (
                  <div key={l as string} className="hero-glass rise rounded-xl px-4 py-3" style={{ ["--i" as string]: i + 1 }}>
                    <p className="hero-muted text-[12px]">{l}</p>
                    <p className="mt-0.5 font-display text-2xl font-bold tabular-nums">{v}</p>
                  </div>
                ))}
              </div>
            </div>
            {GROUPS.map((g) => {
              const list = agents.filter((a) => agentPhase(a) === g.key);
              if (list.length === 0) return null;
              return (
                <section key={g.key} className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="font-display text-xl font-bold tracking-tight">{g.title}</h2>
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-foreground px-2 text-[12px] font-semibold text-background tabular-nums">{list.length}</span>
                    <span className="text-[14px] text-muted-foreground">{g.note}</span>
                  </div>
                  <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {list.map((a, i) => <AgentTile key={a.id} agent={a} index={i} />)}
                    {g.key === GROUPS.find((x) => agents.some((a) => agentPhase(a) === x.key))?.key && <NewAgentTile onClick={() => setOpen(true)} index={list.length} />}
                  </div>
                </section>
              );
            })}
            </>
          ) : (
            <div className="agent-glow relative rounded-3xl border agent-sheen-border bg-card/80 p-8">
              <div className="relative">
                <h2 className="font-display text-2xl font-bold tracking-tight">Your own researcher, working every night.</h2>
                <p className="mt-1.5 text-[15px] text-muted-foreground">Tell your agent who you are looking for. Review its first matches, then come back to fresh people each morning.</p>
                <div className="mt-6"><AgentSteps /></div>
                <Button onClick={() => setOpen(true)} className="mt-6 h-11 rounded-full px-5"><Plus className="mr-1.5 h-4 w-4" />Start a new agent</Button>
              </div>
            </div>
          )}
        </div>
      )}
      <AgentBriefDialog open={open} onOpenChange={setOpen} defaultProjectId={projectId} />
    </AppLayout>
  );
}
