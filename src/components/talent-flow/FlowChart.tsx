/**
 * The talent pipeline: where people came from (left), the facility (center),
 * where they went (right). Ribbon thickness is people. Full names, never cut
 * off. Hover lights one path; a click pins it and opens the people behind it.
 * The rows on each side add up to the number in the middle.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { OrgLogo, faviconUrl } from "@/components/search/Avatars";
import { KIND_LABEL, type PlaceNode, type Side } from "@/lib/talent-flow";
import { FacilityLogo } from "./parts";
import { cn } from "@/lib/utils";

const ROW = 62;
const GAP = 10;

interface Props {
  name: string;
  logo: string | null;
  domain: string | null;
  from: PlaceNode[];
  to: PlaceNode[];
  joined: number;
  left: number;
  picked: string | null;
  onPick: (key: string | null) => void;
}

const ribbon = (x0: number, y0: number, x1: number, y1: number, t: number) => {
  const mx = (x0 + x1) / 2;
  return `M${x0},${y0 - t / 2} C${mx},${y0 - t / 2} ${mx},${y1 - t / 2} ${x1},${y1 - t / 2} L${x1},${y1 + t / 2} C${mx},${y1 + t / 2} ${mx},${y0 + t / 2} ${x0},${y0 + t / 2} Z`;
};

export function FlowChart({ name, logo, domain, from, to, joined, left, picked, onPick }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.floor(e[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const rows = Math.max(from.length, to.length, 3);
  const h = Math.max(300, rows * ROW + (rows - 1) * GAP);
  const cardW = Math.min(300, Math.floor(w * 0.3));
  const centerW = Math.min(210, Math.floor(w * 0.2));
  const cx0 = (w - centerW) / 2;
  const cx1 = cx0 + centerW;
  const active = hover ?? picked;

  const geo = useMemo(() => {
    const total = (ns: PlaceNode[]) => ns.reduce((n, x) => n + x.count, 0);
    const unit = Math.min(ROW - 20, (h * 0.62) / Math.max(1, total(from), total(to)));
    const yOf = (i: number, n: number) => (h - (n * ROW + (n - 1) * GAP)) / 2 + i * (ROW + GAP) + ROW / 2;
    const stack = (ns: PlaceNode[], side: Side) => {
      let acc = h / 2 - ns.reduce((n, x) => n + Math.max(3, x.count * unit), 0) / 2;
      return ns.map((n, i) => {
        const t = Math.max(3, n.count * unit);
        const yc = acc + t / 2;
        acc += t;
        const y = yOf(i, ns.length);
        return { n, y, d: side === "from" ? ribbon(cardW, y, cx0, yc, t) : ribbon(cx1, yc, w - cardW, y, t) };
      });
    };
    const tall = (ns: PlaceNode[]) => ns.reduce((n, x) => n + Math.max(3, x.count * unit), 0);
    // The facility is as tall as its widest stream, so every ribbon lands on it.
    return { from: stack(from, "from"), to: stack(to, "to"), coreH: Math.min(h, Math.max(220, Math.max(tall(from), tall(to)) + 32)) };
  }, [from, to, h, w, cardW, cx0, cx1]);

  const net = joined - left;

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height: h }}>
      {w > 0 && (
        <>
          <svg width={w} height={h} className="absolute inset-0" aria-hidden="true">
            <defs>
              <linearGradient id="tf-in" x1="0" x2="1">
                <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
                <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.85} />
              </linearGradient>
              <linearGradient id="tf-out" x1="0" x2="1">
                <stop offset="0%" stopColor="hsl(var(--flow-out))" stopOpacity={0.8} />
                <stop offset="100%" stopColor="hsl(var(--flow-out))" stopOpacity={0.4} />
              </linearGradient>
            </defs>
            {[...geo.from.map((b) => ({ ...b, fill: "url(#tf-in)" })), ...geo.to.map((b) => ({ ...b, fill: "url(#tf-out)" }))].map((b, i) => (
              <g key={b.n.key} className="flow-ribbon" style={{ ["--i" as string]: i }}>
                <path d={b.d} fill={b.fill} className="transition-opacity duration-200 ease-out" style={{ opacity: active ? (active === b.n.key ? 1 : 0.14) : 0.8 }} />
              </g>
            ))}
          </svg>

          {geo.from.map(({ n, y }) => (
            <Node key={n.key} n={n} side="from" style={{ left: 0, top: y - ROW / 2, width: cardW }} lit={active === n.key} dim={!!active && active !== n.key} pinned={picked === n.key} onHover={setHover} onPick={() => onPick(picked === n.key ? null : n.key)} />
          ))}
          {geo.to.map(({ n, y }) => (
            <Node key={n.key} n={n} side="to" style={{ left: w - cardW, top: y - ROW / 2, width: cardW }} lit={active === n.key} dim={!!active && active !== n.key} pinned={picked === n.key} onHover={setHover} onPick={() => onPick(picked === n.key ? null : n.key)} />
          ))}

          <div
            className="flow-core absolute flex flex-col items-center justify-center gap-2.5 rounded-3xl border border-primary/35 px-4 text-center"
            style={{ left: cx0, width: centerW, top: h / 2 - geo.coreH / 2, height: geo.coreH }}
          >
            <FacilityLogo name={name} logo={logo} domain={domain} size={52} />
            <p className="text-balance text-[14px] font-semibold leading-tight text-foreground">{name}</p>
            <div className="grid w-full grid-cols-2 gap-1.5 text-[12.5px] tabular-nums">
              <span className="rounded-lg bg-primary/15 py-1 font-semibold text-foreground">+{joined} in</span>
              <span className="rounded-lg bg-[hsl(var(--flow-out)/0.16)] py-1 font-semibold text-foreground">−{left} out</span>
            </div>
            <p className="text-[12.5px] text-muted-foreground">Net <span className="font-semibold text-foreground">{net >= 0 ? "+" : "−"}{Math.abs(net)}</span></p>
          </div>
        </>
      )}
    </div>
  );
}

function Node({ n, side, style, lit, dim, pinned, onHover, onPick }: {
  n: PlaceNode; side: Side; style: React.CSSProperties; lit: boolean; dim: boolean; pinned: boolean;
  onHover: (k: string | null) => void; onPick: () => void;
}) {
  const sub = n.special === "home" ? "Trained here, then stayed on"
    : n.special === "rest" ? "Added up. Open to see each one"
    : n.special === "other" ? "Added up. Open to see each one"
    : n.special === "unlisted" ? "Nothing listed on their profile"
    : KIND_LABEL[n.kind][side];
  return (
    <button
      type="button"
      onPointerEnter={(e) => e.pointerType === "mouse" && onHover(n.key)}
      onPointerLeave={(e) => e.pointerType === "mouse" && onHover(null)}
      onClick={onPick}
      aria-pressed={pinned}
      aria-label={`${n.name}, ${n.count} ${side === "from" ? "came from here" : "went here"}. See who.`}
      title={n.name}
      style={{ ...style, height: ROW }}
      className={cn(
        "absolute flex items-center gap-2.5 rounded-2xl border bg-card px-3 text-left shadow-sm",
        "transition-[transform,opacity,border-color,box-shadow] duration-150 ease-out active:scale-[0.97]",
        side === "to" && "flex-row-reverse text-right",
        pinned ? "border-primary ring-2 ring-primary/30" : lit ? "border-primary/60 shadow-md" : "border-border/70",
        dim && "opacity-40",
      )}
    >
      {n.special && n.special !== "home"
        ? <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-[13px] font-semibold text-muted-foreground">{n.special === "unlisted" ? "?" : "+"}</span>
        : <OrgLogo name={n.name} src={n.logo} fallbackSrc={faviconUrl(n.domain)} className="h-9 w-9 rounded-lg" textClassName="text-[11px]" />}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13px] font-medium leading-[1.2] text-foreground">{n.name}</span>
        <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">{sub}</span>
      </span>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[13px] font-semibold tabular-nums text-foreground", side === "from" ? "bg-primary/20" : "bg-[hsl(var(--flow-out)/0.2)]")}>{n.count}</span>
    </button>
  );
}
