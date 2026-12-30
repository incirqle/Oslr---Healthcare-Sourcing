import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Bucket } from "@/lib/talent-flow";

const IN = "hsl(var(--primary))";
const OUT = "hsl(var(--flow-out))";
const AXIS = { fontSize: 12, fill: "hsl(var(--muted-foreground))" };

function Tip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-popover px-3 py-2 text-[13px] shadow-lg">
      <p className="mb-1 font-semibold text-foreground">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-muted-foreground">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          {p.name} <span className="ml-auto pl-4 font-semibold tabular-nums text-foreground">{Math.abs(p.value).toLocaleString()}</span>
        </p>
      ))}
    </div>
  );
}

/** Joined above the line, left below it, so growth and loss read at a glance. */
export function TimelineChart({ rows, onPick }: { rows: Bucket[]; onPick?: (bucket: Bucket, dir: "joined" | "left") => void }) {
  const pick = (dir: "joined" | "left") => (_: unknown, i: number) => { const b = rows[i]; if (b && b[dir] > 0) onPick?.(b, dir); };
  const hand = onPick ? "cursor-pointer" : undefined;
  const data = rows.map((r) => ({ label: r.label, Joined: r.joined, Left: -r.left }));
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer>
        <BarChart data={data} stackOffset="sign" margin={{ top: 8, right: 4, left: -22, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 4" />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(v: number) => String(Math.abs(v))} />
          <Tooltip content={<Tip />} cursor={{ fill: "hsl(var(--muted) / 0.5)" }} />
          <ReferenceLine y={0} stroke="hsl(var(--border))" />
          <Bar dataKey="Joined" stackId="a" fill={IN} radius={[5, 5, 0, 0]} animationDuration={450} onClick={pick("joined")} className={hand} />
          <Bar dataKey="Left" stackId="a" fill={OUT} radius={[5, 5, 0, 0]} animationDuration={450} onClick={pick("left")} className={hand} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HeadcountChart({ series }: { series: { date: string; employee_count: number }[] }) {
  const data = series.filter((p) => p?.date && Number.isFinite(p.employee_count)).map((p) => ({ label: p.date.slice(0, 7), Staff: p.employee_count }));
  if (data.length < 2) return <p className="py-10 text-center text-[13px] text-muted-foreground">No team size history on record.</p>;
  const min = Math.min(...data.map((d) => d.Staff)), max = Math.max(...data.map((d) => d.Staff));
  const pad = Math.max(1, Math.round((max - min) * 0.25));
  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 4, left: -10, bottom: 0 }}>
          <defs>
            <linearGradient id="tf-head" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={IN} stopOpacity={0.45} />
              <stop offset="100%" stopColor={IN} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 4" />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} minTickGap={48} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} domain={[Math.max(0, min - pad), max + pad]} tickFormatter={(v: number) => v.toLocaleString()} width={56} />
          <Tooltip content={<Tip />} />
          <Area type="monotone" dataKey="Staff" stroke={IN} strokeWidth={2} fill="url(#tf-head)" animationDuration={500} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ring with the split beside it. */
export function MixRing({ rows, tone, onPick }: { rows: { key: string; label: string; count: number }[]; tone: "in" | "out"; onPick?: (key: string) => void }) {
  const total = rows.reduce((n, r) => n + r.count, 0);
  const base = tone === "in" ? "var(--primary)" : "var(--flow-out)";
  const shade = (i: number) => (rows[i].key === "unlisted" ? "hsl(var(--muted-foreground) / 0.28)" : `hsl(${base} / ${[1, 0.6, 0.32][i] ?? 0.2})`);
  if (!total) return <p className="py-8 text-center text-[13px] text-muted-foreground">Nobody in this range.</p>;
  return (
    <div className="flex items-center gap-5">
      <div className="relative h-[132px] w-[132px] shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows} dataKey="count" nameKey="label" innerRadius={44} outerRadius={64} paddingAngle={2} strokeWidth={0} startAngle={90} endAngle={-270} animationDuration={500}>
              {rows.map((r, i) => <Cell key={r.key} fill={shade(i)} className={onPick ? "cursor-pointer outline-none" : undefined} onClick={() => onPick?.(r.key)} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-[22px] font-semibold leading-none tabular-nums text-foreground">{total}</span>
          <span className="mt-1 text-[11.5px] text-muted-foreground">people</span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-0.5">
        {rows.map((r, i) => {
          const body = (
            <>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: shade(i) }} />
              <span className="min-w-0 flex-1 text-foreground">{r.label}</span>
              <span className="tabular-nums text-muted-foreground">{Math.round((r.count / total) * 100)}%</span>
              <span className="w-7 text-right font-semibold tabular-nums text-foreground">{r.count}</span>
            </>
          );
          return (
            <li key={r.key}>
              {onPick
                ? <button type="button" onClick={() => onPick(r.key)} aria-label={`${r.label}, ${r.count} people. See who.`} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-[background-color,transform] duration-150 ease-out hover:bg-muted/60 active:scale-[0.99]">{body}</button>
                : <div className="flex items-center gap-2.5 px-2 py-1.5 text-[13px]">{body}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Simple upright bars for tenure bands and similar small counts. */
export function BandChart({ rows, onPick }: { rows: { label: string; count: number }[]; onPick?: (index: number) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="grid h-[180px] items-end gap-2" style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>
      {rows.map((r, i) => {
        const body = (
          <>
            <span className="text-[13px] font-semibold tabular-nums text-foreground">{r.count}</span>
            <span className="band-fill w-full max-w-[56px] rounded-t-lg bg-[hsl(var(--flow-out))]" style={{ height: `${Math.max(2, (r.count / max) * 72)}%`, opacity: r.count ? 0.9 : 0.25 }} />
            <span className="text-center text-[12px] leading-tight text-muted-foreground">{r.label}</span>
          </>
        );
        const cls = "flex h-full flex-col items-center justify-end gap-1.5";
        return onPick && r.count > 0
          ? <button key={r.label} type="button" onClick={() => onPick(i)} aria-label={`${r.label}, ${r.count} people. See who.`} className={`${cls} rounded-lg transition-[background-color,transform] duration-150 ease-out hover:bg-muted/60 active:scale-[0.98]`}>{body}</button>
          : <div key={r.label} className={cls}>{body}</div>;
      })}
    </div>
  );
}
