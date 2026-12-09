import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAgents, useAgentsEnabled } from "@/hooks/useAgents";
import { AgentTile, NewAgentTile, agentPhase } from "./AgentTile";
import { AgentBriefDialog } from "./AgentBriefDialog";

const ORDER = { ready: 0, needs: 1, working: 2, done: 3 } as const;

/** Agents on the Dashboard (all) or a Project (filtered). Hidden for teams without Agents. */
export function ActiveAgentsStrip({ projectId }: { projectId?: string }) {
  const { data: enabled } = useAgentsEnabled();
  const { data: agents = [] } = useAgents(!!enabled);
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
  const list = (projectId ? agents.filter((a) => a.project_id === projectId) : agents)
    .slice().sort((a, b) => ORDER[agentPhase(a)] - ORDER[agentPhase(b)]);
  const waiting = list.reduce((n, a) => n + (a.stats?.waiting ?? 0), 0);
  const openCount = list.filter((a) => agentPhase(a) !== "done").length;
  const shown = list.slice(0, 3);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Your agents</h2>
          <p className="mt-0.5 text-[14px] text-muted-foreground tabular-nums">{openCount} open {openCount === 1 ? "agent" : "agents"} · {waiting} to review</p>
        </div>
        {!projectId && list.length > 0 && (
          <Button asChild variant="outline" className="press rounded-full"><Link to="/agents">All agents <ArrowUpRight className="h-4 w-4" /></Link></Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {shown.map((a, i) => <AgentTile key={a.id} agent={a} index={i} />)}
        <NewAgentTile onClick={() => setOpen(true)} index={shown.length} />
      </div>
      <AgentBriefDialog open={open} onOpenChange={setOpen} defaultProjectId={projectId} />
    </section>
  );
}
