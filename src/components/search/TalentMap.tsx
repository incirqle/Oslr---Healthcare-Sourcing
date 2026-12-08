import { useEffect, useMemo, useRef, useState } from "react";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import statesTopo from "us-atlas/states-10m.json";
import { toTitleCase } from "./candidate-ui";

type StateFeature = GeoJSON.Feature<GeoJSON.Geometry, { name: string }>;
type Place = { city: string; state: string; count: number };

const W = 960;
const H = 600;
const GEO_KEY = "oslr:citygeo:v1";

/** Cached city coordinates (lng, lat); null means the lookup found nothing. */
function readGeoCache(): Record<string, [number, number] | null> {
  try { return JSON.parse(localStorage.getItem(GEO_KEY) || "{}"); } catch { return {}; }
}

let queue: Promise<unknown> = Promise.resolve();
/** One public lookup at a time, about one per second, results kept in the browser. */
function geocode(city: string, state: string): Promise<[number, number] | null> {
  const key = `${city}|${state}`;
  const cache = readGeoCache();
  if (key in cache) return Promise.resolve(cache[key]);
  const job = queue.then(async () => {
    const again = readGeoCache();
    if (key in again) return again[key];
    let hit: [number, number] | null = null;
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&city=${encodeURIComponent(city)}&state=${encodeURIComponent(state)}`;
      const r = await fetch(url, { headers: { Accept: "application/json" } });
      if (r.ok) {
        const j = (await r.json()) as { lat: string; lon: string }[];
        if (j[0]) hit = [Number(j[0].lon), Number(j[0].lat)];
        const next = readGeoCache(); next[key] = hit;
        localStorage.setItem(GEO_KEY, JSON.stringify(next));
      }
    } catch { /* offline: try again next time */ }
    await new Promise((res) => setTimeout(res, 1100));
    return hit;
  });
  queue = job.catch(() => null);
  return job;
}

/** Map of candidates: zooms to the states they are in, with a dot per city sized by count. */
export function TalentMap({ states, places = [], onSelect, onSelectCity, selected, selectedCity }: {
  states: { name: string; count: number }[];
  places?: Place[];
  /** State zoomed into; the map fits to it and shows its counties. */
  selected?: string | null;
  /** "city|state" of the highlighted dot. */
  selectedCity?: string | null;
  onSelect?: (state: string | null) => void;
  onSelectCity?: (city: string, state: string) => void;
}) {
  const [hover, setHover] = useState<{ label: string; n: number; x: number; y: number } | null>(null);
  const [wide, setWide] = useState(false);
  const [coords, setCoords] = useState<Record<string, [number, number] | null>>(() => readGeoCache());
  const [counties, setCounties] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const counts = useMemo(() => new Map(states.map((s) => [s.name, s.count])), [states]);
  const max = Math.max(1, ...states.map((s) => s.count));

  const { shapes, path, active } = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const topo = statesTopo as any;
    const fc = feature(topo, topo.objects.states) as unknown as GeoJSON.FeatureCollection<GeoJSON.Geometry, { name: string }>;
    const activeF = fc.features.filter((f) => counts.has(f.properties.name.toLowerCase()));
    const focusF = selected ? fc.features.find((f) => f.properties.name.toLowerCase() === selected) : undefined;
    const target = focusF ? focusF : !wide && activeF.length > 0 && activeF.length < 12 ? { type: "FeatureCollection", features: activeF } as GeoJSON.FeatureCollection : fc;
    const projection = geoAlbersUsa().fitExtent([[40, 30], [W - 40, H - 30]], target);
    const p = geoPath(projection);
    return {
      path: p,
      active: focusF ? [focusF] : activeF,
      shapes: fc.features.map((f: StateFeature) => {
        const c = p.centroid(f);
        return { name: f.properties.name.toLowerCase(), d: p(f) ?? "", cx: c[0], cy: c[1] };
      }),
    };
  }, [counts, wide, selected]);

  const zoomed = !!selected || (!wide && active.length > 0 && active.length < 12);

  // County lines inside the states with candidates, loaded only when zoomed in.
  useEffect(() => {
    if (!zoomed) { setCounties(null); return; }
    let live = true;
    import("us-atlas/counties-10m.json").then((m) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const topo = (m.default ?? m) as any;
      const ids = new Set(active.map((f) => String(f.id)));
      const d = path(mesh(topo, topo.objects.counties, (a: { id?: string | number }, b: { id?: string | number }) => a !== b && ids.has(String(a.id).slice(0, 2)) && ids.has(String(b.id).slice(0, 2))));
      if (live) setCounties(d ?? null);
    }).catch(() => {});
    return () => { live = false; };
  }, [zoomed, active, path]);

  useEffect(() => {
    let live = true;
    for (const p of places.slice(0, 40)) {
      const key = `${p.city}|${p.state}`;
      if (key in coords) continue;
      geocode(p.city, p.state).then((hit) => live && setCoords((c) => ({ ...c, [key]: hit })));
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places]);

  const projection = path.projection() as ReturnType<typeof geoAlbersUsa>;
  const maxCity = Math.max(1, ...places.map((p) => p.count));
  const dots = places.slice(0, 40).flatMap((p) => {
    const c = coords[`${p.city}|${p.state}`];
    const xy = c ? projection(c) : null;
    return xy ? [{ ...p, x: xy[0], y: xy[1], r: 5 + 17 * Math.sqrt(p.count / maxCity) }] : [];
  }).sort((a, b) => b.count - a.count);
  const labelled = new Set(dots.slice(0, selected ? 14 : 8).map((d) => `${d.city}|${d.state}`));

  const move = (e: React.MouseEvent, label: string, n: number) => {
    const r = wrap.current!.getBoundingClientRect();
    setHover({ label, n, x: e.clientX - r.left, y: e.clientY - r.top });
  };

  return (
    <div ref={wrap} className="relative overflow-hidden rounded-lg">
      {!selected && active.length > 0 && active.length < 12 && (
        <button type="button" onClick={() => setWide((w) => !w)}
          className="absolute right-2 top-2 z-10 rounded-md border border-border bg-card px-2.5 py-1 text-[12.5px] font-medium text-foreground hover:bg-muted/60">
          {wide ? "Zoom to candidates" : "Show whole US"}
        </button>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Map of where candidates are located">
        {shapes.map((s) => {
          const n = counts.get(s.name) ?? 0;
          const isSel = selected === s.name;
          return (
            <path key={s.name} d={s.d}
              onMouseMove={(e) => move(e, toTitleCase(s.name), n)}
              onMouseLeave={() => setHover(null)}
              onClick={() => n > 0 && onSelect?.(isSel ? null : s.name)}
              className={n > 0 ? "cursor-pointer" : ""}
              style={{
                fill: n > 0 ? "hsl(var(--primary))" : "hsl(var(--muted))",
                fillOpacity: n > 0 ? (dots.length ? 0.14 + 0.2 * Math.sqrt(n / max) : 0.22 + 0.78 * Math.sqrt(n / max)) : 0.55,
                stroke: isSel ? "hsl(var(--foreground))" : "hsl(var(--border))",
                strokeWidth: isSel ? 2.5 : 1,
              }} />
          );
        })}
        {counties && <path d={counties} fill="none" pointerEvents="none" style={{ stroke: "hsl(var(--border))", strokeWidth: 0.5, opacity: 0.8 }} />}
        {zoomed && shapes.filter((s) => counts.has(s.name) && Number.isFinite(s.cx)).map((s) => (
          <text key={`sn-${s.name}`} x={s.cx} y={s.cy} textAnchor="middle" pointerEvents="none"
            className="font-semibold uppercase" style={{ fontSize: 13, letterSpacing: 2, fill: "hsl(var(--muted-foreground))", opacity: 0.7 }}>
            {toTitleCase(s.name)}
          </text>
        ))}
        {dots.length === 0 && shapes.map((s) => {
          const n = counts.get(s.name) ?? 0;
          if (n === 0 || !Number.isFinite(s.cx)) return null;
          return (
            <text key={`l-${s.name}`} x={s.cx} y={s.cy + 22} textAnchor="middle" pointerEvents="none"
              className="font-semibold tabular-nums" style={{ fontSize: 15, fill: "hsl(var(--foreground))" }}>{n}</text>
          );
        })}
        {dots.map((d) => (
          <g key={`${d.city}|${d.state}`} className="cursor-pointer"
            onMouseMove={(e) => move(e, `${toTitleCase(d.city)}, ${toTitleCase(d.state)}`, d.count)}
            onMouseLeave={() => setHover(null)}
            onClick={(e) => { e.stopPropagation(); onSelectCity?.(d.city, d.state); }}>
            <circle cx={d.x} cy={d.y} r={d.r} style={{ fill: "hsl(var(--primary))", fillOpacity: selectedCity && selectedCity !== `${d.city}|${d.state}` ? 0.45 : 0.85, stroke: selectedCity === `${d.city}|${d.state}` ? "hsl(var(--foreground))" : "hsl(var(--background))", strokeWidth: selectedCity === `${d.city}|${d.state}` ? 2.5 : 1.5 }} />
            {d.r >= 11 && (
              <text x={d.x} y={d.y + 4} textAnchor="middle" pointerEvents="none" className="font-semibold tabular-nums"
                style={{ fontSize: 12, fill: "hsl(var(--primary-foreground))" }}>{d.count}</text>
            )}
            {(labelled.has(`${d.city}|${d.state}`) || selectedCity === `${d.city}|${d.state}`) && (
              <text x={d.x + d.r + 4} y={d.y + 4} pointerEvents="none" className="font-medium"
                style={{ fontSize: 12.5, fill: "hsl(var(--foreground))", paintOrder: "stroke", stroke: "hsl(var(--card))", strokeWidth: 3 }}>
                {toTitleCase(d.city)}
              </text>
            )}
          </g>
        ))}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-popover px-3 py-1.5 text-[13px] text-popover-foreground shadow-lg"
          style={{ left: hover.x, top: hover.y - 10 }}>
          <span className="font-medium">{hover.label}</span>
          <span className="ml-2 tabular-nums text-muted-foreground">{hover.n} {hover.n === 1 ? "candidate" : "candidates"}</span>
        </div>
      )}
    </div>
  );
}
