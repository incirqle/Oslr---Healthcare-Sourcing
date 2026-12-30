import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({ title, hint, action, children, className }: { title?: string; hint?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border border-border/70 bg-card p-5 shadow-sm", className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="font-display text-[15.5px] font-semibold tracking-[-0.01em] text-foreground">{title}</h2>}
            {hint && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Pill switch. The press shows on pointer-down. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-0.5 rounded-full border border-border/70 bg-muted/60 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full px-3 py-1.5 text-[13px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]",
            value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="ml-1.5 tabular-nums text-muted-foreground">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, tone = "plain", i = 0, onClick }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "in" | "out" | "plain"; i?: number; onClick?: () => void }) {
  const Box = onClick ? "button" : "div";
  return (
    <Box {...(onClick ? { type: "button" as const, onClick } : {})} className={cn("rise block w-full rounded-2xl border border-border/70 bg-card px-5 py-4 text-left shadow-sm", onClick && "transition-[border-color,box-shadow,transform] duration-150 ease-out hover:border-primary/50 hover:shadow-md active:scale-[0.98]")} style={{ ["--i" as string]: i }}>
      <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
        {tone !== "plain" && <span className={cn("h-2 w-2 rounded-full", tone === "in" ? "bg-primary" : "bg-[hsl(var(--flow-out))]")} />}
        {label}
      </p>
      <div className="mt-2 font-display text-[30px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-foreground">{value}</div>
      {sub && <p className="mt-2 text-[13px] leading-snug text-muted-foreground">{sub}</p>}
    </Box>
  );
}

/** Facility logo: the record's logo, then a lookup by website, then initials. */
export function FacilityLogo({ name, logo, domain, size = 48, className }: { name: string; logo?: string | null; domain?: string | null; size?: number; className?: string }) {
  const sources = useMemo(
    () => [logo ?? null, domain ? `https://logo.clearbit.com/${domain}` : null, domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=128` : null].filter((s): s is string => !!s),
    [logo, domain],
  );
  const [i, setI] = useState(0);
  const style = { width: size, height: size };
  const initials = name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
  if (!sources[i]) {
    return <div style={style} className={cn("flex shrink-0 items-center justify-center rounded-xl bg-primary/15 font-display font-semibold text-foreground ring-1 ring-border", className)}><span style={{ fontSize: size * 0.36 }}>{initials}</span></div>;
  }
  return <img src={sources[i]} alt="" style={style} referrerPolicy="no-referrer" onError={() => setI((n) => n + 1)} className={cn("shrink-0 rounded-xl bg-white object-contain p-1 ring-1 ring-border", className)} />;
}

/** Ranked rows with a proportional bar. Names wrap; nothing is cut off. */
export function RankList({ rows, tone = "in", empty, onPick, picked }: {
  rows: { key: string; name: string; count: number; sub?: string; logo?: ReactNode }[];
  tone?: "in" | "out" | "plain"; empty: string; onPick?: (key: string) => void; picked?: string | null;
}) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="py-6 text-center text-[13px] text-muted-foreground">{empty}</p>;
  return (
    <ol className="space-y-1">
      {rows.map((r) => {
        const body = (
          <>
            {r.logo}
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium leading-snug text-foreground">{r.name}</span>
              {r.sub && <span className="block text-[12.5px] text-muted-foreground">{r.sub}</span>}
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                <span className={cn("bar-fill block h-full rounded-full", tone === "in" ? "bg-primary" : tone === "out" ? "bg-[hsl(var(--flow-out))]" : "bg-foreground/45")} style={{ width: `${Math.max(4, (r.count / max) * 100)}%` }} />
              </span>
            </span>
            <span className="min-w-8 shrink-0 pl-1 text-right font-display text-[15px] font-semibold tabular-nums text-foreground">{r.count.toLocaleString()}</span>
          </>
        );
        const cls = cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left", picked === r.key && "bg-primary/10 ring-1 ring-primary/40");
        return (
          <li key={r.key}>
            {onPick ? <button type="button" aria-pressed={picked === r.key} onClick={() => onPick(r.key)} className={cn(cls, "transition-[background-color,transform] duration-150 ease-out hover:bg-muted/60 active:scale-[0.99]")}>{body}</button> : <div className={cls}>{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}
