import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Building2, Check, MapPin, Search, Sparkles, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import oslrLogo from "@/assets/oslr-logo.svg";
import {
  FAMILY_LABEL, findClinicalJobs, previewClinicians,
  type DiscoveredCompany, type DiscoveredJob, type DiscoveryDebug, type PreviewPerson,
} from "@/lib/onboarding-discovery";

export interface OnboardingResult { company: DiscoveredCompany | null; companyInput: string; role: string; location: string | null; fromJob: boolean }
export interface DebugEntry { step: string; request: Record<string, unknown>; debug?: DiscoveryDebug; error?: string; at: number }

type Step = "hello" | "name" | "org" | "jobs" | "ask" | "preview";

const QUICK_ROLES = ["Physician", "Surgeon", "CRNA", "Nurse practitioner", "Physician assistant", "Registered nurse"];

const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

function Logo({ src, name, className }: { src: string | null; name: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return <div className={cn("flex items-center justify-center rounded-lg bg-muted text-muted-foreground", className)}><Building2 className="h-1/2 w-1/2" /></div>;
  }
  return <img src={src} alt={`${name} logo`} onError={() => setBroken(true)} className={cn("rounded-lg bg-background object-contain", className)} />;
}

function Headshot({ person }: { person: PreviewPerson }) {
  const [broken, setBroken] = useState(false);
  if (!person.photo || broken) {
    return <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/15 font-heading text-lg font-semibold text-primary">{initials(person.name)}</div>;
  }
  return <img src={person.photo} alt={person.name} onError={() => setBroken(true)} className="h-16 w-16 rounded-full object-cover ring-2 ring-primary/30" />;
}

/**
 * New-account onboarding, before plans: find the organization, show its open
 * doctor and nursing roles (or ask for one), then two people who fit.
 * Never shows how many people exist in an area.
 */
export function HiringOnboarding({ onDone, onSkip, onDebug, finishLabel = "Set up this search" }: {
  onDone: (r: OnboardingResult) => void | Promise<void>;
  onSkip?: () => void;
  onDebug?: (e: DebugEntry) => void;
  finishLabel?: string;
}) {
  const { user } = useAuth();
  const metaName = String(user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? "").trim();
  const [step, setStep] = useState<Step>("hello");
  const [fullName, setFullName] = useState(metaName);
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  const [companyInput, setCompanyInput] = useState("");
  const [company, setCompany] = useState<DiscoveredCompany | null>(null);
  const [jobs, setJobs] = useState<DiscoveredJob[]>([]);
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [fromJob, setFromJob] = useState(false);
  const [people, setPeople] = useState<PreviewPerson[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const roleRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (step === "ask") roleRef.current?.focus(); }, [step]);

  const TOTAL = 4;
  const progress = step === "hello" || step === "name" ? 1 : step === "org" ? 2 : step === "preview" ? 4 : 3;

  const lookUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = companyInput.trim();
    if (q.length < 2) return;
    setError(null);
    setBusy(`Reading ${q.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")}`);
    const request = { action: "jobs", company: q };
    try {
      const r = await findClinicalJobs(q);
      onDebug?.({ step: "jobs", request, debug: r.debug, at: Date.now() });
      const isDomain = /^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(q);
      // A name-only guess with no roles may be the wrong organization: don't show it back.
      setCompany(r.jobs?.length || isDomain ? r.company : null);
      setJobs(r.jobs ?? []);
      const st = r.jobs?.[0]?.state ?? "";
      if (st) setLocation(st);
      setStep(r.company && r.jobs?.length ? "jobs" : "ask");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "That didn't go through.";
      onDebug?.({ step: "jobs", request, error: msg, at: Date.now() });
      // Never a dead end: an error falls through to asking for the role.
      setCompany(null); setJobs([]); setStep("ask");
    } finally { setBusy(null); }
  };

  const showPreview = async (roleText: string, loc: string, picked: boolean) => {
    setRole(roleText); setFromJob(picked); setError(null);
    setBusy("Finding two people who fit");
    const request = { action: "preview", role: roleText, location: loc || null, exclude_company_id: company?.id ?? null };
    try {
      const r = await previewClinicians(roleText, loc || null, company?.id ?? null);
      onDebug?.({ step: "preview", request, debug: r.debug, at: Date.now() });
      setPeople(r.people ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "That didn't go through.";
      onDebug?.({ step: "preview", request, error: msg, at: Date.now() });
      setPeople([]);
    } finally { setBusy(null); setStep("preview"); }
  };

  const finish = async () => {
    setFinishing(true);
    try { await onDone({ company, companyInput: companyInput.trim(), role, location: location.trim() || null, fromJob }); }
    finally { setFinishing(false); }
  };

  const back = () => {
    setError(null);
    if (step === "preview") setStep(fromJob ? "jobs" : "ask");
    else if (step === "ask") setStep(jobs.length ? "jobs" : "org");
    else if (step === "org") setStep("name");
    else if (step === "name") setStep("hello");
    else setStep("org");
  };

  const pills: { label: string; icon: JSX.Element }[] = [];
  if (fullName.trim() && step !== "hello" && step !== "name") pills.push({ label: fullName.trim(), icon: <Sparkles className="h-3.5 w-3.5" /> });
  if (step !== "org" && step !== "hello" && step !== "name" && (company || companyInput)) pills.push({ label: company?.name ?? companyInput, icon: <Building2 className="h-3.5 w-3.5" /> });
  if (step === "preview" && role) pills.push({ label: role, icon: <Stethoscope className="h-3.5 w-3.5" /> });
  if (step === "preview" && location) pills.push({ label: location, icon: <MapPin className="h-3.5 w-3.5" /> });

  return (
    <div className="onb-stage relative flex min-h-screen w-full flex-col items-center justify-center px-4 py-20">
      <img src={oslrLogo} alt="Oslr" className="absolute left-1/2 top-6 h-10 w-10 -translate-x-1/2 rounded-xl shadow-md" />
      {onSkip && <button onClick={onSkip} className="absolute right-6 top-6 text-sm text-muted-foreground hover:text-foreground sm:right-8 sm:top-7">Skip</button>}
      <div className="onb-modal relative w-full max-w-3xl overflow-hidden rounded-[28px] border border-border/70 bg-card">
        <div className="absolute inset-x-0 top-0 h-[3px] bg-muted/60" aria-label={`Step ${progress} of ${TOTAL}`}>
          <span className="onb-bar block h-full bg-primary" style={{ transform: `scaleX(${progress / TOTAL})` }} />
        </div>
        <div className="absolute right-7 top-6 font-mono text-xs tracking-wider text-muted-foreground">
          0{progress} <span className="opacity-40">/</span> 0{TOTAL}
        </div>
        <div className="flex min-h-[560px] flex-col px-6 pb-8 pt-16 sm:px-16">
        {pills.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {pills.map((p) => (
              <span key={p.label} className="onb-pill inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
                {p.icon}{p.label}
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-1 flex-col justify-center py-6">
        {busy ? (
          <div className="onb-step flex flex-col items-center gap-4 py-20 text-center" role="status">
            <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-primary border-t-transparent" />
            <p className="text-sm text-muted-foreground">{busy}</p>
          </div>
        ) : step === "hello" ? (
          <div key="hello" className="onb-step space-y-6">
            <h1 className="font-heading text-4xl font-semibold tracking-tight sm:text-5xl">Hi{first ? <span className="onb-accent">, {first}</span> : ""}. Let's fill your next clinical role.</h1>
            <p className="max-w-lg text-muted-foreground">Tell us a little bit about yourself and where you're hiring. We'll find your open doctor and nursing roles and show you who fits.</p>
            <Button size="lg" className="press rounded-xl" onClick={() => setStep(first ? "org" : "name")}>Start <ArrowRight className="ml-1 h-4 w-4" /></Button>
          </div>
        ) : step === "name" ? (
          <form key="name" onSubmit={(e) => { e.preventDefault(); if (fullName.trim()) setStep("org"); }} className="onb-step space-y-6">
            <h1 className="font-heading text-4xl font-semibold tracking-tight">Hey there, tell us a little bit about yourself.</h1>
            <p className="text-muted-foreground">First, what's your name?</p>
            <Input autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" aria-label="Your name" className="h-14 rounded-2xl text-base" />
            <Button type="submit" size="lg" className="press rounded-xl" disabled={!fullName.trim()}>Continue <ArrowRight className="ml-1 h-4 w-4" /></Button>
          </form>
        ) : step === "org" ? (
          <form key="org" onSubmit={lookUp} className="onb-step space-y-6">
            <div className="space-y-2">
              <h1 className="font-heading text-4xl font-semibold tracking-tight">Nice to meet you{first ? <>, <span className="onb-accent">{first}</span>.</> : "."} Where are you hiring?</h1>
              <p className="text-muted-foreground">Tell us your hospital, health system or practice. We'll look for the clinical roles you have open.</p>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input autoFocus value={companyInput} onChange={(e) => setCompanyInput(e.target.value)}
                placeholder="denverhealth.org or Denver Health" aria-label="Organization name or website"
                className="h-14 rounded-2xl pl-11 text-base" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => { setCompany(null); setJobs([]); setStep("ask"); }} className="text-sm text-muted-foreground hover:text-foreground">
                I'm not hiring for one organization
              </button>
              <Button type="submit" size="lg" className="press rounded-full" disabled={companyInput.trim().length < 2}>
                Find our roles <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </form>
        ) : step === "jobs" && company ? (
          <div key="jobs" className="onb-step space-y-6">
            <div className="flex items-center gap-3">
              <Logo src={company.logo} name={company.name} className="h-12 w-12 border border-border" />
              <div className="min-w-0">
                <p className="truncate font-medium">{company.name}</p>
                <button onClick={() => { setCompany(null); setJobs([]); setStep("org"); }} className="text-xs text-muted-foreground hover:text-foreground">Not you? Change</button>
              </div>
            </div>
            <div className="space-y-2">
              <h1 className="font-heading text-4xl font-semibold tracking-tight">Want help filling one of these?</h1>
              <p className="text-muted-foreground">Clinical roles {company.name} has posted recently. Pick one to start with.</p>
            </div>
            <div className="space-y-2.5">
              {jobs.map((j, i) => (
                <button key={j.title} onClick={() => { const loc = j.state ?? location; setLocation(loc); void showPreview(j.title, loc, true); }}
                  className="onb-card rise group flex w-full items-center gap-4 rounded-2xl border border-border bg-card p-4 text-left" style={{ ["--i" as string]: i }}>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary"><Stethoscope className="h-5 w-5" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{j.title}</p>
                    <p className="text-xs text-muted-foreground">{FAMILY_LABEL[j.family]}{j.city ? ` · ${j.city}${j.state ? `, ${j.state}` : ""}` : ""}</p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
            <button onClick={() => setStep("ask")} className="text-sm text-muted-foreground hover:text-foreground">A different role</button>
          </div>
        ) : step === "ask" ? (
          <form key="ask" onSubmit={(e) => { e.preventDefault(); if (role.trim().length >= 2) void showPreview(role.trim(), location.trim(), false); }} className="onb-step space-y-6">
            {company && (
              <div className="flex items-center gap-3">
                <Logo src={company.logo} name={company.name} className="h-10 w-10 border border-border" />
                <p className="truncate text-sm font-medium">{company.name}</p>
              </div>
            )}
            <div className="space-y-2">
              <h1 className="font-heading text-4xl font-semibold tracking-tight">Is there a role you'd like us to help fill first?</h1>
              <p className="text-muted-foreground">Pick one or type it in your own words.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK_ROLES.map((r) => (
                <button type="button" key={r} onClick={() => setRole(r)}
                  className={cn("onb-card rounded-full border px-4 py-2 text-sm", role === r ? "border-primary bg-primary/15 text-foreground" : "border-border bg-card text-muted-foreground")}
                  aria-pressed={role === r}>
                  {role === r && <Check className="mr-1 inline h-3.5 w-3.5" />}{r}
                </button>
              ))}
            </div>
            <Input ref={roleRef} value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Interventional cardiologist" aria-label="Role" className="h-12 rounded-xl" />
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Where? e.g. Denver, CO" aria-label="Location" className="h-12 rounded-xl pl-11" />
            </div>
            <div className="flex items-center justify-between">
              <button type="button" onClick={back} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Back</button>
              <Button type="submit" size="lg" className="press rounded-full" disabled={role.trim().length < 2}>Continue <ArrowRight className="ml-1 h-4 w-4" /></Button>
            </div>
          </form>
        ) : (
          <div key="preview" className="onb-step space-y-6">
            <div className="space-y-2">
              <h1 className="font-heading text-4xl font-semibold tracking-tight">
                {people.length ? "A first look at who's out there" : "We'll start the search for you"}
              </h1>
              <p className="text-muted-foreground">
                {people.length
                  ? `Two people who fit ${role}${location ? ` in ${location}` : ""}. Oslr finds the rest and keeps looking with an Agent.`
                  : "Oslr will search for this role and an Agent will keep looking every day."}
              </p>
            </div>
            {people.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {people.map((p, i) => (
                  <div key={p.name + i} className="rise flex flex-col gap-4 rounded-2xl border border-border bg-card p-5" style={{ ["--i" as string]: i }}>
                    <div className="flex items-center gap-3">
                      <Headshot person={p} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{p.name}</p>
                        <p className="line-clamp-2 text-sm text-muted-foreground">{p.title === p.title.toLowerCase() ? p.title.replace(/\b\w/g, (c) => c.toUpperCase()) : p.title}</p>
                      </div>
                    </div>
                    {p.workplace && (
                      <div className="flex items-center gap-2 border-t border-border pt-3">
                        <Logo src={p.workplace_logo} name={p.workplace} className="h-7 w-7 border border-border" />
                        <div className="min-w-0 text-xs">
                          <p className="truncate text-foreground">{p.workplace}</p>
                          {p.city && <p className="text-muted-foreground">{p.city}{p.state ? `, ${p.state}` : ""}</p>}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-sm">
              <Sparkles className="h-4 w-4 shrink-0 text-primary" />
              <span>We'll set up a project for <span className="font-medium">{role}</span>, ready when you're in.</span>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex items-center justify-between">
              <button onClick={back} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Back</button>
              <Button size="lg" className="press rounded-full" onClick={finish} disabled={finishing}>{finishLabel} <ArrowRight className="ml-1 h-4 w-4" /></Button>
            </div>
          </div>
        )}
        </div>
        {step !== "hello" && !busy && (
          <button onClick={back} className="inline-flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> Previous question</button>
        )}
        </div>
      </div>
    </div>
  );
}
