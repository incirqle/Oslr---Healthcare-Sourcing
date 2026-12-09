import type { ReactNode } from "react";

/** Compact dark summary banner shared by Agents-style pages. */
export function PageHero({ eyebrow, icon, value, caption, action, stats }: {
  eyebrow: string; icon?: ReactNode; value: ReactNode; caption: string; action?: ReactNode;
  stats: [string, ReactNode][];
}) {
  return (
    <div className="hero-panel rise grid gap-4 rounded-2xl p-5 sm:p-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="flex flex-col justify-between gap-4">
        <p className="hero-muted flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.14em]">{icon}{eyebrow}</p>
        <div className="flex flex-wrap items-baseline gap-3">
          <span className="font-display text-5xl font-bold leading-none tracking-tight tabular-nums">{value}</span>
          <span className="hero-muted text-[16px]">{caption}</span>
        </div>
        {action && <div className="flex flex-wrap items-center gap-4 [&_button]:hero-action [&_a]:hero-action">{action}</div>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {stats.map(([l, v], i) => (
          <div key={l} className="hero-glass rise rounded-xl px-4 py-3" style={{ ["--i" as string]: i + 1 }}>
            <p className="hero-muted text-[12px]">{l}</p>
            <p className="mt-0.5 font-display text-2xl font-bold tabular-nums">{v}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
