import { useState } from "react";
import { Navigate } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { HiringOnboarding, type DebugEntry, type OnboardingResult } from "@/components/onboarding/HiringOnboarding";

/**
 * Test page for the new-account onboarding. Runs the real lookups but never
 * creates a project or touches billing; the side panel shows each lookup,
 * whether it was reused, and how many provider records it read.
 */
export default function OnboardingLab() {
  const { user, loading } = useAuth();
  const [runKey, setRunKey] = useState(0);
  const [log, setLog] = useState<DebugEntry[]>([]);
  const [result, setResult] = useState<OnboardingResult | null>(null);

  if (loading) return null;
  if (!user) return <Navigate to="/auth" replace />;

  const records = log.reduce((n, e) => n + (e.debug?.provider_records ?? 0), 0);
  const reset = () => { setRunKey((k) => k + 1); setLog([]); setResult(null); };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-background lg:grid-cols-[minmax(0,1fr)_360px]">
      <main className="relative min-w-0 pt-10 lg:pt-0">
        <div className="absolute bottom-4 left-4 z-10 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          Test mode · nothing is saved
        </div>
        {result ? (
          <div className="mx-auto flex max-w-xl flex-col gap-4 px-5 py-24">
            <h1 className="font-heading text-2xl font-semibold">Finished</h1>
            <p className="text-muted-foreground">A real new account would now save these answers, get a project for each picked role, then see the plan screen.</p>
            <pre className="overflow-auto rounded-xl border border-border bg-card p-4 text-xs">{JSON.stringify(result, null, 2)}</pre>
            <Button onClick={reset} className="w-fit"><RotateCcw className="mr-2 h-4 w-4" />Run again</Button>
          </div>
        ) : (
          <HiringOnboarding key={runKey} onDone={setResult} onSkip={reset} finishLabel="Finish test"
            onDebug={(e) => setLog((l) => [e, ...l])} />
        )}
      </main>
      <aside className="border-t border-border bg-card/60 p-5 lg:border-l lg:border-t-0">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-heading text-sm font-semibold">Lookups</h2>
          <Button size="sm" variant="outline" onClick={reset}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />Restart</Button>
        </div>
        <p className="mb-4 text-xs text-muted-foreground">Provider records read this run: <span className="font-medium text-foreground">{records}</span>. Reused lookups read zero.</p>
        <ul className="space-y-3">
          {log.length === 0 && <li className="text-xs text-muted-foreground">Enter an organization to start. Try denverhealth.org, orthovirginia.com, or a small practice.</li>}
          {log.map((e) => (
            <li key={e.at} className="rounded-xl border border-border bg-background p-3 text-xs">
              <div className="mb-1 flex justify-between font-medium">
                <span>{e.step === "jobs" ? "Open roles" : "Two-person preview"}</span>
                <span className={e.error ? "text-destructive" : e.debug?.cache ? "text-primary" : "text-muted-foreground"}>
                  {e.error ? "Failed" : e.debug?.cache ? "Reused" : "Fresh"}
                </span>
              </div>
              <p className="text-muted-foreground">{String(e.request.company ?? e.request.role ?? "")}{e.request.location ? ` · ${e.request.location}` : ""}</p>
              {e.debug && <p className="mt-1 text-muted-foreground">{e.debug.ms} ms · {e.debug.provider_records} records</p>}
              {e.error && <p className="mt-1 text-destructive">{e.error}</p>}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
