import { Link } from "react-router-dom";
import { ArrowUpRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { OrgLogo, PersonAvatar } from "@/components/search/Avatars";
import { useCountUp } from "@/hooks/useCountUp";
import type { AgentRow } from "@/hooks/useAgents";

export type AgentPhase = "ready" | "working" | "needs" | "done";

export function agentPhase(a: AgentRow): AgentPhase {
  const s = a.stats ?? { waiting: 0, approved: 0, passed: 0 };
  if (a.status === "completed" || (a.goal && s.approved >= a.goal)) return "done";
  if (s.waiting > 0) return "ready";
  if (a.status === "paused") return "needs";
  return "working";
}

const CHIP: Record<AgentPhase, { label: string; cls: string }> = {
  ready: { label: "Ready", cls: "tint-mint" },
  working: { label: "Working", cls: "tint-sky" },
  needs: { label: "Needs you", cls: "tint-amber" },
  done: { label: "Goal reached", cls: "bg-muted text-muted-foreground" },
};

export function FaceStack({ faces, extra = 0, size = "h-8 w-8", ring = "ring-2 ring-card" }: { faces: { name: string; pic: string }[]; extra?: number; size?: string; ring?: string }) {
  if (!faces.length && extra <= 0) return null;
  return (
    <div className="flex items-center -space-x-2">
      {faces.map((f, i) => <PersonAvatar key={i} name={f.name || "?"} src={f.pic} className={cn(size, ring)} textClassName="text-[10px]" />)}
      {extra > 0 && <span className={cn(size, ring, "flex items-center justify-center rounded-full bg-foreground text-[10px] font-semibold text-background tabular-nums")}>+{extra}</span>}
    </div>
  );
}

export function AgentTile({ agent, index = 0 }: { agent: AgentRow; index?: number }) {
  const s = agent.stats ?? { waiting: 0, approved: 0, passed: 0 };
  const phase = agentPhase(agent);
  const chip = CHIP[phase];
  const big = phase === "ready" ? s.waiting : s.approved;
  const n = useCountUp(big);
  const faces = agent.preview?.faces ?? [];
  const logos = agent.preview?.logos ?? [];
  const total = phase === "ready" ? s.waiting : s.approved;
  const pct = agent.goal ? Math.min(100, Math.round((s.approved / agent.goal) * 100)) : 0;

  return (
    <Link
      to={`/agents/${agent.id}`}
      style={{ ["--i" as string]: index }}
      className={cn(
        "rise press lift group flex h-full min-w-0 flex-col rounded-2xl border bg-card p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        phase === "ready" ? "border-primary/40 agent-glow" : "border-border/70",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold", chip.cls)}>
          <span className={cn("h-1.5 w-1.5 rounded-full bg-current", phase === "working" && "agent-spark")} />{chip.label}
        </span>
        <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
      </div>
      <p className="mt-2 truncate font-display text-[16px] font-semibold tracking-tight">{agent.name}</p>
      {logos.length > 0 && (
        <div className="mt-2 flex gap-1.5">
          {logos.map((l) => (
            <OrgLogo key={l.name} name={l.name} src={l.logo} fallbackSrc={l.domain ? `https://www.google.com/s2/favicons?domain=${l.domain}&sz=64` : null} className="h-7 w-7 rounded-md border border-border/60 bg-background" />
          ))}
        </div>
      )}
      <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{agent.brief}</p>
      <div className="mt-auto flex items-end justify-between gap-3 pt-3">
        <div>
          <p className={cn("font-display text-3xl font-bold leading-none tracking-tight tabular-nums", phase === "ready" && "text-[hsl(var(--ink-mint))]")}>{n}</p>
          <p className="mt-1 whitespace-nowrap text-[12px] text-muted-foreground">{phase === "ready" ? "people to review" : phase === "needs" ? agent.pause_reason ?? "saved so far" : "saved so far"}</p>
        </div>
        <FaceStack faces={faces} extra={Math.max(0, total - faces.length)} />
      </div>
      {agent.goal ? (
        <div className="mt-3 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="bar-fill h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">{s.approved} of {agent.goal}</span>
        </div>
      ) : null}
    </Link>
  );
}

export function NewAgentTile({ onClick, index = 0 }: { onClick: () => void; index?: number }) {
  return (
    <button type="button" onClick={onClick} style={{ ["--i" as string]: index }}
      className="rise press lift flex h-full min-h-[160px] flex-col items-start rounded-2xl border border-dashed border-border p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Plus className="h-5 w-5" /></span>
      <p className="mt-4 font-display text-[17px] font-semibold">New agent</p>
      <p className="mt-1 text-[13px] text-muted-foreground">Describe who you want once. New clinicians show up every morning.</p>
    </button>
  );
}
