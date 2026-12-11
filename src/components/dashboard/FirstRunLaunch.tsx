import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bot, Search, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useAgents, useAgentsEnabled, useCreateAgent } from "@/hooks/useAgents";
import { FaceStack } from "@/components/agents/AgentTile";
import { kickoffBrief, readKickoff, writeKickoff, type Kickoff } from "@/lib/first-run-kickoff";

const tidy = (t: string) => (t === t.toLowerCase() ? t.replace(/\b\w/g, (c) => c.toUpperCase()) : t);

/** First Dashboard visit after signup: starts the Agent for the picked role and points straight at the people. */
export function FirstRunLaunch() {
  const { user } = useAuth();
  const [k, setK] = useState<Kickoff | null>(() => (user ? readKickoff(user.id) : null));
  const { data: agentsOn, isFetched } = useAgentsEnabled();
  const { data: agents = [] } = useAgents(!!agentsOn && !!k?.agentId);
  const create = useCreateAgent();
  const fired = useRef(false);

  const save = (next: Kickoff) => { if (user) writeKickoff(user.id, next); setK(next); };

  useEffect(() => {
    if (!user || !k || k.status !== "pending" || !isFetched || fired.current) return;
    fired.current = true;
    if (!agentsOn) { save({ ...k, status: "failed" }); return; }
    create.mutateAsync({ request_id: k.requestId, name: tidy(k.role).slice(0, 120), brief: kickoffBrief(k.role, k.location), per_day: 10, project_id: k.projectId })
      .then((r) => save({ ...k, status: r.warning ? "failed" : "started", agentId: r.agent_id, error: r.warning }))
      .catch((e: Error) => save({ ...k, status: "failed", error: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, k?.status, isFetched, agentsOn]);

  if (!k || k.status === "seen") return null;
  const role = tidy(k.role);
  const brief = kickoffBrief(role, k.location);
  const agent = agents.find((a) => a.id === k.agentId);
  const waiting = agent?.stats?.waiting ?? 0;
  const faces = agent?.preview?.faces ?? [];
  const searchHref = `/projects/${k.projectId}/search?q=${encodeURIComponent(brief)}`;
  const dismiss = () => save({ ...k, status: "seen" });

  return (
    <section className="launch-panel rise relative overflow-hidden rounded-3xl p-6 sm:p-8" aria-live="polite">
      <button type="button" onClick={dismiss} aria-label="Hide" className="absolute right-4 top-4 rounded-full p-1.5 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] journey-ink">Your first search</p>
      {k.status === "pending" ? (
        <div className="mt-2 flex items-center gap-4">
          <span className="h-9 w-9 shrink-0 animate-spin rounded-full border-[3px] border-primary border-t-transparent" />
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Finding {role} clinicians{k.location ? ` in ${k.location}` : ""}</h2>
            <p className="mt-1 text-muted-foreground">Your Agent is pulling the first people now. This takes under a minute.</p>
          </div>
        </div>
      ) : k.status === "started" ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4">
            {faces.length > 0 ? <FaceStack faces={faces.slice(0, 5)} size="h-12 w-12" ring="ring-2 ring-background" /> : <span className="launch-icon flex h-12 w-12 items-center justify-center rounded-2xl"><Bot className="h-6 w-6" /></span>}
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                {waiting > 0 ? <>{waiting} {role} {waiting === 1 ? "clinician is" : "clinicians are"} <span className="journey-ink">ready for you</span></> : <>Your {role} Agent is <span className="journey-ink">running</span></>}
              </h2>
              <p className="mt-1 text-muted-foreground">Approve or pass each one. Your Agent learns and brings new people every morning.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link to={searchHref} onClick={dismiss} className="press inline-flex h-11 items-center gap-2 rounded-full border border-primary/50 px-5 text-sm font-semibold hover:bg-primary/10"><Search className="h-4 w-4" />Full search</Link>
            <Link to={`/agents/${k.agentId}`} onClick={dismiss} className="journey-cta press">Review them <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Your {role} project is <span className="journey-ink">ready</span></h2>
            <p className="mt-1 text-muted-foreground">Run the search to see every {role} clinician{k.location ? ` in ${k.location}` : ""}.</p>
          </div>
          <Link to={searchHref} onClick={dismiss} className="journey-cta press">See the clinicians <ArrowRight className="h-4 w-4" /></Link>
        </div>
      )}
    </section>
  );
}
