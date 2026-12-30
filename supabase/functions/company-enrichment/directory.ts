/**
 * directory.ts: a facility's own public staff directory, read from the page
 * list it publishes for search engines (robots.txt → sitemap). No vendor and
 * no credits: a handful of plain page fetches.
 *
 * Why (HSS audit, 2026-12-30): profiles alone showed 5 orthopedic surgeons
 * leaving in five years. Senior doctors rarely put an end date on a hospital
 * they left, so the hospital's own directory is the better word on who is
 * there today. Someone whose profile still says they work here but who is not
 * on the directory is a lead that they left; someone "left" by their profile
 * who is still on the directory did not.
 *
 * A directory is a snapshot of today and never proves a date. Name matching
 * is deliberately forgiving (nicknames, middle names, married names) so the
 * error leans toward "listed": a false "not listed" is the costly mistake.
 */

export interface DirectoryEntry { tokens: string[]; url: string }
export interface Directory {
  /** Where the profile pages live, e.g. "hss.edu/profiles/doctors". */
  source: string;
  url: string;
  /** People on the doctor and provider pages. */
  listed: number;
  entries: DirectoryEntry[];
}
export type Listing = "listed" | "not_listed" | "unknown";

const CREDENTIALS = new Set([
  "md", "do", "phd", "mph", "mba", "ms", "msc", "mbbs", "mbchb", "dpm", "dds", "dmd", "facs", "faaos", "faafp", "facp", "facc", "faap", "frcs", "frcsc",
  "np", "fnp", "aprn", "dnp", "pa", "pac", "rn", "bsn", "msn", "crna", "pt", "dpt", "ot", "atc", "cht", "jr", "sr", "ii", "iii", "iv", "dr", "prof", "mr", "mrs", "ms", "esq",
]);
/** Words that make a page a topic, not a person. */
const NOT_A_NAME = new Set([
  "medicine", "surgery", "center", "centre", "clinic", "clinics", "services", "service", "care", "health", "department", "search", "about", "locations", "location",
  "specialty", "specialties", "doctor", "doctors", "physician", "physicians", "provider", "providers", "staff", "team", "find", "our", "the", "and", "of", "for", "program",
  "directory", "profile", "profiles", "index", "results", "page", "sports", "spine", "hip", "knee", "hand", "foot", "ankle", "pain", "cancer", "heart", "news", "contact",
  "appointment", "appointments", "insurance", "patient", "patients", "pediatric", "orthopedic", "orthopaedic", "institute", "hospital", "medical", "group", "faq", "all",
]);
const NICKNAMES: Record<string, string> = {
  bill: "william", billy: "william", bob: "robert", bobby: "robert", mike: "michael", jim: "james", jimmy: "james", tom: "thomas", dave: "david", tony: "anthony",
  joe: "joseph", rick: "richard", dick: "richard", rich: "richard", ted: "theodore", liz: "elizabeth", beth: "elizabeth", betsy: "elizabeth", kate: "katherine",
  katie: "katherine", kathy: "katherine", kathryn: "katherine", catherine: "katherine", cathy: "katherine", sue: "susan", andy: "andrew", drew: "andrew",
  larry: "lawrence", chuck: "charles", charlie: "charles", jack: "john", steve: "stephen", steven: "stephen", jenny: "jennifer", peggy: "margaret", meg: "margaret",
  maggie: "margaret", hank: "henry", harry: "henry", gene: "eugene", fred: "frederick", gus: "august", ned: "edward", ed: "edward", eddie: "edward", jerry: "gerald",
  terry: "terrence", debbie: "deborah", deb: "deborah", vicky: "victoria", vicki: "victoria", sandy: "sandra", patty: "patricia", trish: "patricia", abby: "abigail",
};

/** "FAAFP Carlos Hernández-Torres, MD" → ["carlos", "hernandez", "torres"]. */
export function nameTokens(name: string | null | undefined): string[] {
  const raw = String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\([^)]*\)/g, " ").replace(/[.'’`]/g, "").replace(/pa-c\b/g, "pac").replace(/[^a-z]+/g, " ").trim();
  const all = raw ? raw.split(" ") : [];
  const kept = all.filter((t) => !CREDENTIALS.has(t));
  // "Anh Do": a credential that is really the surname stays when dropping it would leave one word.
  const tokens = kept.length >= 2 ? kept : all;
  // Middle initials go; a trailing initial stays so "Sean B." reads as not checkable.
  return tokens.filter((t, i) => t.length > 1 || i === tokens.length - 1);
}

const PROFILE_HINT = /doctor|physician|provider|profile|find-a-doc|findadoc|our-team|\/team|staff|\/bio|people|clinician|surgeon|specialist|faculty/i;
const DOCTOR_HINT = /doctor|physician|provider|find-a-doc|findadoc|surgeon|\/dr\b/i;

function slugEntry(url: string): { group: string; entry: DirectoryEntry } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const segs = u.pathname.split("/").filter(Boolean);
  if (segs.length < 2 && !PROFILE_HINT.test(u.hostname)) return null;
  if (segs.length === 0) return null;
  const slug = decodeURIComponent(segs[segs.length - 1]).replace(/\.(html?|aspx?|php)$/i, "");
  // A-to-Z folders ("/provider-directory/s/…") are one directory.
  const group = `${u.hostname.replace(/^www\./, "")}/${segs.slice(0, -1).map((s) => (s.length === 1 ? "*" : s)).join("/")}`.replace(/\/$/, "");
  if (!PROFILE_HINT.test(group)) return null;
  if (!/^[a-z][a-z'_-]*[a-z](-\d+)?$/i.test(slug)) return null;
  const tokens = nameTokens(slug.replace(/[-_]/g, " "));
  if (tokens.length < 2 || tokens.length > 6 || tokens.some((t) => NOT_A_NAME.has(t))) return null;
  return { group, entry: { tokens, url } };
}

/** The staff directory inside a site's page list, or null when it has none we can read. */
export function buildDirectory(urls: string[]): Directory | null {
  const groups = new Map<string, { total: number; entries: Map<string, DirectoryEntry> }>();
  for (const url of new Set(urls)) {
    let host = "", path = "";
    try { const u = new URL(url); host = u.hostname.replace(/^www\./, ""); path = u.pathname; } catch { continue; }
    const segs = path.split("/").filter(Boolean);
    const key = `${host}/${segs.slice(0, -1).map((s) => (s.length === 1 ? "*" : s)).join("/")}`.replace(/\/$/, "");
    const g = groups.get(key) ?? { total: 0, entries: new Map<string, DirectoryEntry>() };
    g.total++;
    const hit = slugEntry(url);
    // The same person under www and the bare domain is one listing.
    if (hit && !g.entries.has(hit.entry.tokens.join(" "))) g.entries.set(hit.entry.tokens.join(" "), hit.entry);
    groups.set(key, g);
  }
  // A real directory is a folder of at least 10 pages, most of them named after a person.
  const kept = [...groups.entries()].filter(([, g]) => g.entries.size >= 10 && g.entries.size / g.total >= 0.5)
    .sort((a, b) => b[1].entries.size - a[1].entries.size);
  if (kept.length === 0) return null;
  const doctors = kept.filter(([k]) => DOCTOR_HINT.test(k));
  const main = (doctors.length ? doctors : kept)[0];
  const all = new Map<string, DirectoryEntry>();
  for (const [, g] of kept) for (const [k, e] of g.entries) if (!all.has(k)) all.set(k, e);
  const source = main[0].replace(/(\/\*)+$/, "");
  return {
    source,
    url: `https://${new URL([...main[1].entries.values()][0].url).hostname}/${source.split("/").slice(1).join("/")}`,
    listed: (doctors.length ? doctors : kept).reduce((n, [, g]) => n + g.entries.size, 0),
    entries: [...all.values()],
  };
}

const canon = (t: string) => NICKNAMES[t] ?? t;
function firstFits(a: string, b: string): boolean {
  if (a === b || canon(a) === canon(b)) return true;
  return Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a));
}

/** Looks people up on a directory by name, in any word order. */
export function directoryIndex(dir: Directory): (name: string | null | undefined) => Listing {
  const byToken = new Map<string, DirectoryEntry[]>();
  for (const e of dir.entries) for (const t of e.tokens) (byToken.get(t) ?? byToken.set(t, []).get(t)!).push(e);
  return (name) => {
    const p = nameTokens(name);
    if (p.length < 2 || p[p.length - 1].length < 2 || p[0].length < 2) return "unknown";
    const first = p[0];
    // Any family-name word may be the one the directory uses (married and double names).
    for (const family of p.slice(1).reverse()) {
      if (family.length < 2) continue;
      for (const e of byToken.get(family) ?? []) {
        if (e.tokens.some((t) => t !== family && firstFits(first, t))) return "listed";
      }
    }
    return "not_listed";
  };
}

/* ------------------------------------------------------------------ */
/* Reading the site (the only I/O here)                                 */
/* ------------------------------------------------------------------ */

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const MAX_FILES = 30;
const MAX_BYTES = 20_000_000;

/** The whole read gives up after this long, so a slow site never holds a report. */
const BUDGET_MS = 30_000;

export type Getter = (url: string, timeoutMs: number, allowed?: (url: string) => boolean) => Promise<string | null>;

/**
 * Only the facility's own site is ever read: https, its domain or a subdomain,
 * never an IP address. A site's robots.txt, sitemap index and redirects are
 * outside text and could otherwise point the server anywhere.
 */
export function onSite(url: string, host: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(h)) return false;
  return h === host || h.endsWith(`.${host}`);
}

export const httpGet: Getter = async (url, timeoutMs, allowed = () => true) => {
  try {
    const signal = AbortSignal.timeout(timeoutMs);
    let res: Response | null = null;
    for (let hop = 0, next = url; hop < 4; hop++) {
      if (!allowed(next)) return null;
      res = await fetch(next, { headers: { "User-Agent": UA, Accept: "*/*" }, signal, redirect: "manual" });
      const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (!to) break;
      await res.body?.cancel();
      next = new URL(to, next).toString();
      res = null;
    }
    if (!res || !res.ok || !res.body) { await res?.body?.cancel(); return null; }
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) { await res.body.cancel(); return null; }
    let bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > MAX_BYTES) return null;
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
};

export const sitemapLocs = (xml: string): string[] =>
  [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/g)].map((m) => m[1].replace(/&amp;/g, "&"));

const cleanHost = (d: string) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];

/** Reads the facility's site and returns its staff directory, or null. Never throws. */
export async function readDirectory(domain: string | null | undefined, get: Getter = httpGet): Promise<Directory | null> {
  const host = cleanHost(String(domain ?? ""));
  if (!onSite(`https://${host}/`, host)) return null;
  const allowed = (u: string) => onSite(u, host);
  const deadline = Date.now() + BUDGET_MS;
  const hosts = [`www.${host}`, host, ...["doctors", "providers", "physicians", "findadoctor"].map((p) => `${p}.${host}`)];
  const robots = await Promise.all(hosts.map((h) => get(`https://${h}/robots.txt`, 8000, allowed).catch(() => null)));
  const queue: string[] = [];
  hosts.forEach((h, i) => {
    const listed = [...(robots[i] ?? "").matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]).filter(allowed);
    if (listed.length) queue.push(...listed);
    else if (i < 2 || robots[i] !== null) queue.push(`https://${h}/sitemap.xml`);
  });
  const seen = new Set<string>();
  const urls: string[] = [];
  let files = 0;
  while (queue.length && files < MAX_FILES && Date.now() < deadline) {
    const batch = queue.splice(0, 5).filter((u) => !seen.has(u));
    batch.forEach((u) => seen.add(u));
    files += batch.length;
    const pages = await Promise.all(batch.map((u) => get(u, Math.max(1000, Math.min(15000, deadline - Date.now())), allowed).catch(() => null)));
    for (const xml of pages) {
      if (!xml) continue;
      const locs = sitemapLocs(xml);
      if (/<sitemapindex/i.test(xml)) {
        const own = locs.filter(allowed);
        locs.length = 0;
        locs.push(...own);
        // Staff pages first: a large site can list hundreds of files.
        queue.unshift(...locs.filter((u) => PROFILE_HINT.test(u)));
        queue.push(...locs.filter((u) => !PROFILE_HINT.test(u)));
      } else {
        for (const u of locs) urls.push(u);
      }
    }
  }
  return buildDirectory(urls);
}
