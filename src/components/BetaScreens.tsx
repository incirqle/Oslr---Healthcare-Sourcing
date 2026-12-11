import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { DEFAULT_SELECTION, PlanPicker, type PlanSelection } from "@/components/PlanPicker";
import { OslrWordmark } from "@/components/brand/OslrWordmark";

/** Plans step: Pro first, white gloss, Back to the results, sign out, invite codes. */
export function PaywallChoice({ onCheckout, onRedeemed, onSignOut, onBack, roleTitle, embedded = false }: {
  onCheckout: (sel: PlanSelection) => void; onRedeemed: () => void; onSignOut: () => void;
  onBack?: () => void; roleTitle?: string | null; embedded?: boolean;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [selection, setSelection] = useState<PlanSelection>(DEFAULT_SELECTION);
  const [catalogKey, setCatalogKey] = useState(0);

  const redeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (code.replace(/[\s_-]+/g, "").toLowerCase() === "oslrbeta") {
      const { data: r, error: e2 } = await supabase.functions.invoke("billing", { body: { action: "redeem_code", code } });
      setBusy(false);
      if (e2) return toast.error("That code couldn't be used right now. Try again.");
      if (!r?.ok) return toast.error(r?.reason === "invite_required"
        ? "This code is available only for an invited email address. Ask the person who invited you to approve this email."
        : "That code isn't valid.");
      toast.success("Beta price applied. Starter is now $115 a month.");
      setSelection({ plan: "starter", interval: "month" });
      setCatalogKey((k) => k + 1);
      setShowCode(false);
      return;
    }
    const { data, error } = await supabase.rpc("redeem_beta_code", { _code: code });
    setBusy(false);
    if (error) return toast.error(error.message.includes("invite_required")
      ? "This code is available only for an invited email address. Ask the person who invited you to approve this email."
      : "That code couldn't be used right now. Try again.");
    if (!data) return toast.error("That code isn't valid.");
    toast.success(/^protrial/.test(code.replace(/[\s_-]+/g, "").toLowerCase()) ? "Pro trial active. Enjoy 7 days on the Pro plan." : "Invite pass active. Enjoy 5 days on Oslr.");
    onRedeemed();
  };

  const planName = selection.plan === "pro" ? "Pro" : "Starter";
  const body = (
    <div className="journey-step space-y-7">
      <div className="space-y-2 text-center">
        <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
          {roleTitle ? <>Your <span className="journey-ink">{roleTitle}</span> search is ready.</> : <>Your search is <span className="journey-ink">ready</span>.</>}
        </h1>
        <p className="mx-auto max-w-md text-muted-foreground">Pick how you want to run it. Change or cancel anytime.</p>
      </div>
      <PlanPicker key={catalogKey} value={selection} onChange={setSelection} />
      <div className="flex flex-col items-center gap-3">
        <button type="button" className="journey-cta press" onClick={() => onCheckout(selection)}>
          Start with {planName} <ArrowRight className="h-4 w-4" />
        </button>
        <p className="text-center text-xs text-muted-foreground">Searches are free. Credits only spend on contact details we find.</p>
        <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setShowCode((v) => !v)}>
          Have a code?
        </button>
        {showCode && (
          <form onSubmit={redeem} className="flex w-full max-w-xs gap-2">
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Invite code" aria-label="Invite code" className="journey-input h-10 rounded-full px-4 text-sm" />
            <Button type="submit" variant="outline" className="rounded-full" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Apply"}</Button>
          </form>
        )}
      </div>
    </div>
  );
  if (embedded) return body;

  return (
    <JourneyShell onBack={onBack} onSignOut={onSignOut} progress={1}>
      {body}
    </JourneyShell>
  );
}

/** White gloss frame shared by the signup journey and the plan screens. */
export function JourneyShell({ children, onBack, onSignOut, onSkip, progress, counter, tags, wide = true }: {
  children: React.ReactNode; onBack?: () => void; onSignOut?: () => void; onSkip?: () => void;
  progress?: number; counter?: string; tags?: React.ReactNode; wide?: boolean;
}) {
  return (
    <div className="journey-stage relative flex min-h-screen w-full flex-col items-center px-4 pb-12 pt-6 sm:pt-8">
      <header className="mb-6 flex w-full max-w-4xl items-center justify-between">
        <div className="w-24">
          {onBack && (
            <button type="button" onClick={onBack} className="journey-chip press inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium">
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
          )}
        </div>
        <OslrWordmark className="h-7" />
        <div className="flex w-24 justify-end gap-3 text-sm text-muted-foreground">
          {onSkip && <button type="button" onClick={onSkip} className="hover:text-foreground">Skip</button>}
          {onSignOut && <button type="button" onClick={onSignOut} className="hover:text-foreground">Sign out</button>}
        </div>
      </header>
      <main className={`journey-card relative w-full overflow-hidden rounded-[32px] ${wide ? "max-w-4xl" : "max-w-3xl"}`}>
        {progress !== undefined && (
          <div className="absolute inset-x-0 top-0 h-1 bg-muted/70" aria-label={counter ? `Step ${counter}` : undefined}>
            <span className="journey-bar block h-full" style={{ transform: `scaleX(${progress})` }} />
          </div>
        )}
        {counter && <div className="absolute right-7 top-6 font-mono text-xs tracking-wider text-muted-foreground">{counter}</div>}
        <div className="flex min-h-[540px] flex-col px-6 pb-9 pt-14 sm:px-14">
          {tags}
          <div className="flex flex-1 flex-col justify-center">{children}</div>
        </div>
      </main>
    </div>
  );
}

const Choice = ({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) => (
  <div className="space-y-2">
    <Label>{label}</Label>
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button type="button" key={o} onClick={() => onChange(o)}
          className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${value === o ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
          {o}
        </button>
      ))}
    </div>
  </div>
);

/** Shown when the beta pass runs out: feedback first, then the paid plan. */
export function BetaEnded({ userId, email, onCheckout, onSignOut }: { userId: string; email?: string | null; onCheckout: () => void; onSignOut: () => void }) {
  const [experience, setExperience] = useState("");
  const [intuitive, setIntuitive] = useState("");
  const [easy, setEasy] = useState("");
  const [suggestions, setSuggestions] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { data: prof } = await supabase.from("profiles").select("company_id").eq("user_id", userId).maybeSingle();
    const { error } = await supabase.from("beta_feedback").insert({
      user_id: userId, company_id: prof?.company_id ?? null, user_email: email ?? null,
      experience, intuitive, easy_to_use: easy, suggestions: suggestions.trim() || null,
    });
    setBusy(false);
    if (error) return toast.error("Your feedback didn't send. Try again.");
    setSent(true);
  };

  return (
    <div className="journey-stage flex min-h-screen flex-col items-center justify-center gap-6 p-6">
      <OslrWordmark className="h-7" />
      <div className="journey-card w-full max-w-md space-y-6 rounded-[28px] p-7">
        <div className="space-y-1">
          <h1 className="font-heading text-xl font-semibold">Your invite pass has ended</h1>
          <p className="text-sm text-muted-foreground">Thanks for trying Oslr early. Tell us how it went.</p>
        </div>
        {sent ? (
          <div className="space-y-4">
            <p className="text-sm">Feedback sent. Thank you.</p>
            <button type="button" className="journey-cta press w-full" onClick={onCheckout}>Choose a plan to keep going</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <Choice label="How was your experience?" value={experience} onChange={setExperience} options={["Great", "Good", "Okay", "Poor"]} />
            <Choice label="Was it intuitive?" value={intuitive} onChange={setIntuitive} options={["Yes", "Mostly", "No"]} />
            <Choice label="Was it easy to use?" value={easy} onChange={setEasy} options={["Yes", "Mostly", "No"]} />
            <div className="space-y-2">
              <Label htmlFor="sugg">Any suggestions for future use?</Label>
              <Textarea id="sugg" value={suggestions} onChange={(e) => setSuggestions(e.target.value)} rows={4} maxLength={4000} />
            </div>
            <button type="submit" className="journey-cta press w-full" disabled={busy || !experience || !intuitive || !easy}>{busy ? "Sending…" : "Send feedback"}</button>
          </form>
        )}
        <button className="w-full text-xs text-muted-foreground hover:text-foreground" onClick={onSignOut}>Sign out</button>
      </div>
    </div>
  );
}
