import { useEffect, useRef, useState } from "react";
import { ArrowRight, Building2, Check, MapPin, Search, Sparkles, Stethoscope, UserRound, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { JourneyShell } from "@/components/BetaScreens";
import {
  FAMILY_LABEL, findClinicalJobs, previewClinicians,
  type DiscoveredCompany, type DiscoveredJob, type DiscoveryDebug, type PreviewPerson,
} from "@/lib/onboarding-discovery";
import {
  HIRE_TYPES, JOB_ROLES, JOURNEY_TOTAL, MAX_STAGED_PROJECTS, journeyProgress, nextStep, prevStep, quickRoles, jobsForHires, hiresPhrase, shortPlace,
  type JourneyStep,
} from "@/lib/signup-journey";

export interface OnboardingResult {
  company: DiscoveredCompany | null; companyInput: string;
  role: string; roles: string[]; location: string | null; fromJob: boolean;
  fullName: string; jobRole: string; hiringFor: "own" | "clients" | null; hiresTypes: string[];
}
export interface DebugEntry { step: string; request: Record<string, unknown>; debug?: DiscoveryDebug; error?: string; at: number }

const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
const tidy = (t: string) => (t === t.toLowerCase() ? t.replace(/\b\w/g, (c) => c.toUpperCase()) : t);
/** "Physician - Hand Surgeon (Full Time)" reads as "Hand Surgeon". */
export const cleanRole = (t: string) => t.replace(/^(physician|provider)\s*[-–:]\s*/i, "").replace(/\s*\((full|part)[ -]?time\)|\s*\(prn\)/gi, "").trim() || t;
const JOBS_PER_PAGE = 6;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Logo({ src, name, className }: { src: string | null; name: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) return <div className={cn("flex items-center justify-center rounded-xl bg-muted text-muted-foreground", className)}><Building2 className="h-1/2 w-1/2" /></div>;
  return <img src={src} alt={`${name} logo`} onError={() => setBroken(true)} className={cn("rounded-xl bg-background object-contain", className)} />;
}

function Headshot({ person }: { person: PreviewPerson }) {
  const [broken, setBroken] = useState(false);
  if (!person.photo || broken) return <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/25 font-heading text-xl font-semibold journey-ink">{initials(person.name)}</div>;
  return <img src={person.photo} alt={person.name} onError={() => setBroken(true)} className="h-20 w-20 rounded-full object-cover ring-4 ring-primary/25" />;
}

const H = ({ children }: { children: React.ReactNode }) => <h1 className="font-heading text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.6rem]">{children}</h1>;
const Sub = ({ children }: { children: React.ReactNode }) => <p className="max-w-xl text-base text-muted-foreground sm:text-lg">{children}</p>;
const Cta = (p: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...p} className={cn("journey-cta press", p.className)} />;

/**
 * New-account journey before payment: who they are, where they work, what they hire,
 * which open roles to fill, a short buildup, two real people (never an area count), then plans.
 */
export function HiringOnboarding({ onDone, onSkip, onSignOut, onDebug, renderPlans, initialStep = "hello", finishLabel = "Finish" }: {
  onDone: (r: OnboardingResult) => void | Promise<void>;
  onSkip?: () => void;
  onSignOut?: () => void;
  onDebug?: (e: DebugEntry) => void;
  /** The plans step; without it the journey ends at the results (test page). */
  renderPlans?: (ctx: { onBack: () => void; roleTitle: string | null }) => React.ReactNode;
  initialStep?: JourneyStep;
  finishLabel?: string;
}) {
  const { user } = useAuth();
  const metaName = String(user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? "").trim();
  const [step, setStep] = useState<JourneyStep>(initialStep);
  const [fullName, setFullName] = useState(metaName);
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  const [jobRole, setJobRole] = useState("");
  const [otherRole, setOtherRole] = useState(false);
  const [hiringFor, setHiringFor] = useState<"own" | "clients" | null>(null);
  const [companyInput, setCompanyInput] = useState("");
  const [company, setCompany] = useState<DiscoveredCompany | null>(null);
  const [jobs, setJobs] = useState<DiscoveredJob[]>([]);
  const [hires, setHires] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [fromJob, setFromJob] = useState(false);
  const [people, setPeople] = useState<PreviewPerson[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [jobPage, setJobPage] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const roleRef = useRef<HTMLInputElement>(null);
  const run = useRef(0);

  // Only the open roles that match what they said they hire; none matching goes straight to "which role first?".
  const shownJobs = jobsForHires(jobs, hires);
  const noneMatch = !!company && jobs.length > 0 && shownJobs.length === 0;
  const flow = { hasName: !!first, hasCompany: !!company, hasJobs: shownJobs.length > 0 };
  const go = (s: JourneyStep) => setStep(s);
  const next = () => go(nextStep(step, flow));
  const back = () => go(prevStep(step, flow));
  useEffect(() => { if (step === "ask") roleRef.current?.focus(); }, [step]);

  const lookUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = companyInput.trim();
    if (q.length < 2) return;
    setBusy(`Looking up ${q.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")}`);
    const request = { action: "jobs", company: q };
    let found: DiscoveredCompany | null = null;
    try {
      const r = await findClinicalJobs(q);
      onDebug?.({ step: "jobs", request, debug: r.debug, at: Date.now() });
      const isDomain = /^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q);
      // A name-only guess with no roles may be the wrong organization: don't show it back.
      found = r.jobs?.length || isDomain ? r.company : null;
      setJobs(found ? r.jobs ?? [] : []); setJobPage(0);
      const st = r.jobs?.[0]?.state ?? "";
      if (st) setLocation(st);
    } catch (err) {
      onDebug?.({ step: "jobs", request, error: err instanceof Error ? err.message : "failed", at: Date.now() });
      setJobs([]);
    } finally {
      setCompany(found); setBusy(null);
      go(found ? "confirm" : "hires");
    }
  };

  const startBuildup = (roles: string[], loc: string, fromPosting: boolean) => {
    roles = roles.map(cleanRole);
    const main = roles[0];
    setPicked(roles); setRole(main); setFromJob(fromPosting); setLocation(loc);
    setPeople([]); go("buildup");
    const id = ++run.current;
    const request = { action: "preview", role: main, location: loc || null, exclude_company_id: company?.id ?? null };
    const lookup = previewClinicians(main, loc || null, company?.id ?? null)
      .then((r) => { onDebug?.({ step: "preview", request, debug: r.debug, at: Date.now() }); return r.people ?? []; })
      .catch((err) => { onDebug?.({ step: "preview", request, error: err instanceof Error ? err.message : "failed", at: Date.now() }); return [] as PreviewPerson[]; });
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const beat = reduce ? 300 : 1200;
    (async () => {
      const [found] = await Promise.all([lookup, wait(beat)]);
      if (run.current !== id) return;
      setPeople(found.slice(0, 2)); go("reveal");
    })();
  };

  const result = (): OnboardingResult => ({
    company, companyInput: companyInput.trim(), role, roles: (picked.length ? picked : [role]).slice(0, MAX_STAGED_PROJECTS),
    location: location.trim() || null, fromJob, fullName: fullName.trim(), jobRole, hiringFor, hiresTypes: hires,
  });
  const unlock = async () => {
    setFinishing(true);
    try { await onDone(result()); } finally { setFinishing(false); }
    if (renderPlans) go("plans");
  };

  if (step === "plans" && renderPlans) {
    return <>{renderPlans({ onBack: () => go(role ? "reveal" : "hello"), roleTitle: role ? tidy(role) : null })}</>;
  }

  const tags: { label: string; icon: JSX.Element }[] = [];
  const order: JourneyStep[] = ["hello", "name", "role", "for", "org", "confirm", "hires", "jobs", "ask", "buildup", "reveal"];
  const at = order.indexOf(step);
  if (at > order.indexOf("name") && fullName.trim()) tags.push({ label: fullName.trim(), icon: <Sparkles className="h-3.5 w-3.5" /> });
  if (at > order.indexOf("role") && jobRole) tags.push({ label: jobRole, icon: <UserRound className="h-3.5 w-3.5" /> });
  if (at > order.indexOf("confirm") && (company || companyInput)) tags.push({ label: company?.name ?? companyInput, icon: <Building2 className="h-3.5 w-3.5" /> });
  if (at > order.indexOf("ask") && role) tags.push({ label: tidy(role), icon: <Stethoscope className="h-3.5 w-3.5" /> });

  const n = journeyProgress(step);
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const where = company?.name ?? (companyInput.trim() || null);

  return (
    <JourneyShell
      onBack={step !== "hello" && !busy ? back : undefined}
      onSkip={onSkip ? () => { onSkip(); if (renderPlans) go("plans"); } : undefined} onSignOut={onSkip ? undefined : onSignOut}
      progress={n / JOURNEY_TOTAL} counter={`0${n} / 0${JOURNEY_TOTAL}`} wide={false}
      tags={tags.length > 0 && step !== "reveal" ? (
        <div className="mb-2 flex flex-wrap gap-2">
          {tags.map((t) => <span key={t.label} className="journey-tag inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs text-muted-foreground">{t.icon}{t.label}</span>)}
        </div>
      ) : undefined}
    >
      {busy ? (
        <div className="journey-step flex flex-col items-center gap-4 py-20 text-center" role="status">
          <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-primary border-t-transparent" />
          <p className="text-muted-foreground">{busy}</p>
        </div>
      ) : step === "hello" ? (
        <div key="hello" className="journey-step space-y-7">
          <H>Hi{first ? <span className="journey-ink">, {first}</span> : " there"}. Let's set Oslr up around how you hire.</H>
          <Sub>A few quick questions about you and the roles you're filling. Then we'll show you who's out there.</Sub>
          <Cta onClick={next}>Start <ArrowRight className="h-4 w-4" /></Cta>
        </div>
      ) : step === "name" ? (
        <form key="name" onSubmit={(e) => { e.preventDefault(); if (fullName.trim()) next(); }} className="journey-step space-y-7">
          <H>First, what's your name?</H>
          <input autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" aria-label="Your name" className="journey-input w-full px-5" />
          <Cta type="submit" disabled={!fullName.trim()}>Continue <ArrowRight className="h-4 w-4" /></Cta>
        </form>
      ) : step === "role" ? (
        <div key="role" className="journey-step space-y-7">
          <H>Nice to meet you{first ? <>, <span className="journey-ink">{first}</span></> : ""}. What's your role?</H>
          <div className="flex flex-wrap gap-2.5">
            {JOB_ROLES.map((r) => (
              <button key={r} type="button" aria-pressed={jobRole === r && !otherRole} onClick={() => { setJobRole(r); setOtherRole(false); go("for"); }}
                className="journey-chip rounded-full px-4 py-2.5 text-sm font-medium">{r}</button>
            ))}
            <button type="button" aria-pressed={otherRole} onClick={() => { setOtherRole(true); setJobRole(""); }} className="journey-chip rounded-full px-4 py-2.5 text-sm font-medium">Something else</button>
          </div>
          {otherRole && (
            <form onSubmit={(e) => { e.preventDefault(); if (jobRole.trim()) go("for"); }} className="flex flex-col gap-3 sm:flex-row">
              <input autoFocus value={jobRole} onChange={(e) => setJobRole(e.target.value)} placeholder="Your role" aria-label="Your role" className="journey-input flex-1 px-5" />
              <Cta type="submit" disabled={!jobRole.trim()}>Continue <ArrowRight className="h-4 w-4" /></Cta>
            </form>
          )}
        </div>
      ) : step === "for" ? (
        <div key="for" className="journey-step space-y-7">
          <H>Who are you hiring for?</H>
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              { v: "own", t: "My own organization", d: "A hospital, health system or practice I work for", i: <Building2 className="h-5 w-5" /> },
              { v: "clients", t: "My clients", d: "I recruit for other organizations", i: <Users className="h-5 w-5" /> },
            ] as const).map((o) => (
              <button key={o.v} type="button" aria-pressed={hiringFor === o.v} onClick={() => { setHiringFor(o.v); go("org"); }}
                className="journey-chip flex flex-col items-start gap-3 rounded-2xl p-5 text-left">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/20 journey-ink">{o.i}</span>
                <span><span className="block font-medium">{o.t}</span><span className="text-sm text-muted-foreground">{o.d}</span></span>
              </button>
            ))}
          </div>
        </div>
      ) : step === "org" ? (
        <form key="org" onSubmit={lookUp} className="journey-step space-y-7">
          <div className="space-y-3">
            <H>Where do you work?</H>
            <Sub>Drop in your website. We'll find your organization and the clinical roles it has open.</Sub>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input autoFocus value={companyInput} onChange={(e) => setCompanyInput(e.target.value)}
              placeholder="orthovirginia.com or OrthoVirginia" aria-label="Organization website or name" className="journey-input w-full pl-12 pr-5" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => { setCompany(null); setJobs([]); go("hires"); }} className="text-sm text-muted-foreground hover:text-foreground">I'd rather skip this</button>
            <Cta type="submit" disabled={companyInput.trim().length < 2}>Find us <ArrowRight className="h-4 w-4" /></Cta>
          </div>
        </form>
      ) : step === "confirm" && company ? (
        <div key="confirm" className="journey-step space-y-7">
          <H>Is this you?</H>
          <div className="journey-chip flex items-center gap-4 rounded-3xl p-5">
            <Logo src={company.logo} name={company.name} className="h-16 w-16 border border-border" />
            <div className="min-w-0">
              <p className="truncate font-heading text-xl font-semibold">{company.name}</p>
              {company.domain && <p className="truncate text-sm text-muted-foreground">{company.domain}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Cta onClick={next}>Yes, that's us <Check className="h-4 w-4" /></Cta>
            <button type="button" onClick={() => { setCompany(null); setJobs([]); go("org"); }} className="text-sm text-muted-foreground hover:text-foreground">No, change it</button>
          </div>
        </div>
      ) : step === "hires" ? (
        <div key="hires" className="journey-step space-y-7">
          <div className="space-y-3">
            <H>What do you typically hire for?</H>
            <Sub>Pick all that apply.</Sub>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {HIRE_TYPES.map((h) => (
              <button key={h} type="button" aria-pressed={hires.includes(h)} onClick={() => setHires((l) => toggle(l, h))}
                className="journey-chip inline-flex items-center rounded-full px-4 py-2.5 text-sm font-medium">
                {hires.includes(h) && <Check className="mr-1.5 h-3.5 w-3.5" />}{h}
              </button>
            ))}
          </div>
          <Cta onClick={() => { setJobPage(0); setPicked([]); next(); }} disabled={!hires.length}>Continue <ArrowRight className="h-4 w-4" /></Cta>
        </div>
      ) : step === "jobs" && company ? (
        <div key="jobs" className="journey-step space-y-5">
          <div className="flex items-center gap-4">
            <Logo src={company.logo} name={company.name} className="h-14 w-14 shrink-0 border border-border" />
            <div className="min-w-0">
              <H>Want help filling these?</H>
              <p className="mt-1 text-sm text-muted-foreground">Open clinical roles at {company.name}. Pick any to start.</p>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {shownJobs.slice(jobPage * JOBS_PER_PAGE, (jobPage + 1) * JOBS_PER_PAGE).map((j) => {
              const on = picked.includes(j.title);
              return (
                <button key={j.title} type="button" aria-pressed={on} onClick={() => { setPicked((l) => toggle(l, j.title)); if (!on && j.state) setLocation(j.state); }}
                  className="journey-chip flex w-full items-center gap-3 rounded-2xl p-3 text-left" title={cleanRole(j.title)}>
                  <Logo src={company.logo} name={company.name} className="h-10 w-10 shrink-0 border border-border" />
                  <span className="min-w-0 flex-1">
                    <span className="block line-clamp-2 break-words text-[15px] font-medium leading-snug">{cleanRole(j.title)}</span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{FAMILY_LABEL[j.family]}{shortPlace(j.city, j.state) && <> · <span className="whitespace-nowrap">{shortPlace(j.city, j.state)}</span></>}</span>
                  </span>
                  <span className={cn("journey-check flex h-6 w-6 shrink-0 items-center justify-center rounded-full border", on ? "border-transparent bg-primary text-primary-foreground" : "border-border")}>{on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
                </button>
              );
            })}
          </div>
          {shownJobs.length > JOBS_PER_PAGE && (
            <div className="flex items-center justify-center gap-3 text-sm text-muted-foreground">
              <button type="button" disabled={jobPage === 0} onClick={() => setJobPage((x) => x - 1)} className="hover:text-foreground disabled:opacity-40">Previous</button>
              <span className="tabular-nums">{jobPage + 1} of {Math.ceil(shownJobs.length / JOBS_PER_PAGE)}</span>
              <button type="button" disabled={(jobPage + 1) * JOBS_PER_PAGE >= shownJobs.length} onClick={() => setJobPage((x) => x + 1)} className="hover:text-foreground disabled:opacity-40">More roles</button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => go("ask")} className="text-sm text-muted-foreground hover:text-foreground">A different role</button>
            <Cta disabled={!picked.length} onClick={() => {
              const j = jobs.find((x) => x.title === picked[0]);
              startBuildup(picked, j?.state ?? location, true);
            }}>Yes, help me fill {picked.length > 1 ? `these ${picked.length}` : "this"} <ArrowRight className="h-4 w-4" /></Cta>
          </div>
        </div>
      ) : step === "ask" ? (
        <form key="ask" onSubmit={(e) => { e.preventDefault(); const r = role.trim(); if (r.length >= 2) { setPicked([r]); startBuildup([r], location.trim(), false); } }} className="journey-step space-y-6">
          <div className="space-y-3">
            <H>Which role should we help you fill first?</H>
            <Sub>{noneMatch ? `We found no open ${hiresPhrase(hires)} postings at ${company!.name} right now. ` : ""}Tap one or type it in your own words.</Sub>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {quickRoles(hires, jobs.map((j) => j.title)).map((r) => (
              <button type="button" key={r} aria-pressed={role === r} onClick={() => setRole(r)} className="journey-chip rounded-full px-4 py-2.5 text-sm font-medium">{r}</button>
            ))}
          </div>
          <input ref={roleRef} value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Interventional cardiologist" aria-label="Role" className="journey-input w-full px-5" />
          <div className="relative">
            <MapPin className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Where? e.g. Denver, CO" aria-label="Location" className="journey-input w-full pl-12 pr-5" />
          </div>
          <Cta type="submit" disabled={role.trim().length < 2}>Help me fill this <ArrowRight className="h-4 w-4" /></Cta>
        </form>
      ) : step === "buildup" ? (
        <div key="buildup" className="journey-step space-y-7 text-center">
          <H>Finding <span className="journey-ink">{tidy(role)}</span> clinicians{location ? ` in ${location}` : ""}</H>
          <div className="grid gap-4 sm:grid-cols-2" role="status" aria-label="Finding clinicians">
            {[0, 1].map((i) => (
              <div key={i} className="journey-chip flex flex-col items-center gap-4 rounded-3xl p-6">
                <div className="h-20 w-20 animate-pulse rounded-full bg-muted" />
                <div className="h-4 w-32 animate-pulse rounded-full bg-muted" />
                <div className="h-3 w-44 animate-pulse rounded-full bg-muted/70" />
                <div className="mt-2 h-8 w-full animate-pulse rounded-xl bg-muted/60" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div key="reveal" className="journey-step space-y-7">
          <div className="space-y-3 text-center">
            <H>{people.length ? <>Here's who's <span className="journey-ink">out there</span>.</> : <>We'll start the search the <span className="journey-ink">moment you're in</span>.</>}</H>
            <p className="mx-auto max-w-xl text-muted-foreground sm:text-lg">
              {people.length ? `A first look at ${tidy(role)} clinicians${location ? ` in ${location}` : ""}. More are waiting inside.`
                : `Your ${tidy(role)} search runs as soon as you're in, and an Agent keeps looking every day.`}
            </p>
          </div>
          {people.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {people.map((p, i) => (
                <div key={p.name + i} className="journey-reveal journey-chip flex flex-col items-center gap-4 rounded-3xl p-6 text-center" style={{ ["--i" as string]: i }}>
                  <Headshot person={p} />
                  <div className="min-w-0">
                    <p className="font-heading text-lg font-semibold">{p.name}</p>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{tidy(p.title)}</p>
                  </div>
                  {p.workplace && (
                    <div className="flex w-full items-center justify-center gap-2.5 border-t border-border/70 pt-4">
                      <Logo src={p.workplace_logo} name={p.workplace} className="h-8 w-8 border border-border" />
                      <div className="min-w-0 text-left text-xs">
                        <p className="truncate font-medium">{p.workplace}</p>
                        {p.city && <p className="text-muted-foreground">{p.city}{p.state ? `, ${p.state}` : ""}</p>}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="journey-reveal flex items-center justify-center gap-2 text-sm" style={{ ["--i" as string]: 2 }}>
            <Sparkles className="h-4 w-4 journey-ink" />
            <span>Your {picked.length > 1 ? "projects and Agent start" : "project and Agent start"} the moment you're in.</span>
          </div>
          <div className="flex justify-center">
            <Cta onClick={unlock} disabled={finishing}>{renderPlans ? "Choose your plan" : finishLabel} <ArrowRight className="h-4 w-4" /></Cta>
          </div>
        </div>
      )}
    </JourneyShell>
  );
}
