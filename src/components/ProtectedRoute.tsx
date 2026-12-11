import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { ReactNode, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PaywallChoice, BetaEnded } from "@/components/BetaScreens";
import { EmbeddedCheckoutDialog } from "@/components/EmbeddedCheckoutDialog";
import { stripePromise } from "@/lib/stripe";
import { DEFAULT_SELECTION, type PlanSelection } from "@/components/PlanPicker";
import { HiringOnboarding, type OnboardingResult } from "@/components/onboarding/HiringOnboarding";
import { ONBOARDING_BRIEF_KEY, onboardingDoneKey } from "@/lib/onboarding-discovery";
import { readKickoff, writeKickoff } from "@/lib/first-run-kickoff";

const STAGED_KEY = (uid: string) => `oslr_onboarding_staged:${uid}`;

/** Save who they are and turn the picked roles into ready projects; never blocks reaching plans. */
async function stageProject(userId: string, r: OnboardingResult) {
  localStorage.setItem(ONBOARDING_BRIEF_KEY, JSON.stringify({ role: r.role, location: r.location, organization: r.company?.name ?? r.companyInput }));
  try {
    const { data: prof } = await supabase.from("profiles").select("company_id").eq("user_id", userId).maybeSingle();
    const companyId = prof?.company_id ?? null;
    await supabase.from("signup_answers").upsert({
      user_id: userId, company_id: companyId, job_role: r.jobRole || null, hiring_for: r.hiringFor,
      organization_name: r.company?.name ?? (r.companyInput || null), organization_domain: r.company?.domain ?? null,
      hires_types: r.hiresTypes, picked_roles: r.roles, location: r.location,
    });
    if (r.fullName) await supabase.from("profiles").update({ full_name: r.fullName }).eq("user_id", userId);
    // Going Back and forward again must not create the same projects twice.
    const key = r.roles.join("|") + "@" + (r.location ?? "");
    if (!companyId || localStorage.getItem(STAGED_KEY(userId)) === key) return;
    const { data: existing } = await supabase.from("projects").select("role_title").eq("company_id", companyId).in("role_title", r.roles.map((x) => x.slice(0, 120)));
    const have = new Set((existing ?? []).map((x) => x.role_title));
    const fresh = r.roles.filter((role) => !have.has(role.slice(0, 120)));
    if (fresh.length) await supabase.from("projects").insert(fresh.map((role) => ({
      company_id: companyId, created_by: userId, name: role.slice(0, 80), role_title: role.slice(0, 120), location: r.location,
    })));
    localStorage.setItem(STAGED_KEY(userId), key);
    // The first role's project gets its Agent started on the first Dashboard visit.
    const main = r.roles[0];
    const { data: proj } = await supabase.from("projects").select("id").eq("company_id", companyId).eq("role_title", main.slice(0, 120)).order("created_at", { ascending: false }).limit(1).maybeSingle();
    const prev = readKickoff(userId);
    if (proj?.id && prev?.projectId !== proj.id) {
      writeKickoff(userId, { projectId: proj.id, role: main, location: r.location, requestId: crypto.randomUUID(), status: "pending" });
    }
  } catch { /* the plan screen still comes next */ }
}

const IS_PREVIEW = window.location.hostname.includes("-preview--");

type Access = "checking" | "ok" | "choose" | "beta-ended" | "redirecting" | "error";
// Remember a passed check for this browser tab so every page isn't re-checked.
const okKey = (uid: string) => `oslr_access_ok:${uid}`;

/**
 * Signed-in users need either the paid Starter plan or a workspace the
 * owner has approved (billing_exemptions). Everyone else goes straight
 * to checkout.
 */
class SignedOutError extends Error {}

/** Call the billing function; a rejected login becomes SignedOutError, other failures carry the real reason. */
async function callBilling(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("billing", { body });
  if (error) {
    const res = (error as { context?: Response }).context;
    let reason: string | undefined;
    try { reason = res ? (await res.clone().json())?.error : undefined; } catch { /* not json */ }
    if (res?.status === 401) throw new SignedOutError(reason || "Please sign in again.");
    throw new Error(reason || "Checkout is unavailable right now. Try again shortly.");
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

type BetaRow = { active: boolean } | null;
async function getBeta(): Promise<BetaRow> {
  const { data } = await supabase.rpc("beta_status");
  const row = Array.isArray(data) ? data[0] : null;
  return row ? { active: !!row.active } : null;
}

async function goToCheckout() {
  const checkout = await callBilling({ action: "checkout", origin: window.location.origin });
  if (!checkout?.url) throw new Error("Checkout is unavailable right now. Try again shortly.");
  window.location.href = checkout.url;
}

function usePaidAccess(userId: string | undefined, onSignedOut: () => void) {
  const [access, setAccess] = useState<Access>("checking");
  const [msg, setMsg] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!userId) return;
    if (sessionStorage.getItem(okKey(userId))) { setAccess("ok"); return; }
    let cancelled = false;
    let timer: number | undefined;
    (async () => {
      try {
        const { data: prof } = await supabase.from("profiles").select("company_id").eq("user_id", userId).maybeSingle();
        const companyId = prof?.company_id;
        if (!companyId) throw new SignedOutError("No workspace found.");
        const { data: ex } = await supabase.from("billing_exemptions" as never).select("company_id").eq("company_id", companyId).maybeSingle();
        if (ex) { sessionStorage.setItem(okKey(userId), "1"); if (!cancelled) setAccess("ok"); return; }
        const status = await callBilling({ action: "status" });
        if (status?.subscribed) { sessionStorage.setItem(okKey(userId), "1"); if (!cancelled) setAccess("ok"); return; }
        const beta = await getBeta();
        if (cancelled) return;
        if (beta?.active) {
          setAccess("ok");
          // Re-check every minute so the pass locks the moment a limit is hit.
          timer = window.setTimeout(() => setTick((t) => t + 1), 60_000);
          return;
        }
        setAccess(beta ? "beta-ended" : "choose");
      } catch (e) {
        if (cancelled) return;
        if (e instanceof SignedOutError) { onSignedOut(); return; }
        setMsg(e instanceof Error ? e.message : "Checkout is unavailable right now.");
        setAccess("error");
      }
    })();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, tick]);

  const checkout = async () => {
    setAccess("redirecting");
    try { await goToCheckout(); } catch (e) { setMsg(e instanceof Error ? e.message : "Checkout is unavailable right now."); setAccess("error"); }
  };
  return { access, msg, checkout, recheck: () => setTick((t) => t + 1) };
}

const Spinner = ({ label }: { label?: string }) => (
  <div className="flex h-screen flex-col items-center justify-center gap-3">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    {label && <p className="text-sm text-muted-foreground">{label}</p>}
  </div>
);

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const { access, msg, checkout, recheck } = usePaidAccess(user?.id, () => { void signOut(); });
  const [embeddedOpen, setEmbeddedOpen] = useState(false);
  const [selection, setSelection] = useState<PlanSelection>(DEFAULT_SELECTION);
  const startCheckout = (sel: PlanSelection = selection) => {
    setSelection(sel);
    if (stripePromise) setEmbeddedOpen(true);
    else checkout();
  };
  const [onboarded, setOnboarded] = useState(() => !!user && !!localStorage.getItem(onboardingDoneKey(user.id)));
  useEffect(() => { if (user) setOnboarded(!!localStorage.getItem(onboardingDoneKey(user.id))); }, [user]);
  const markOnboarded = () => { if (user) localStorage.setItem(onboardingDoneKey(user.id), "1"); setOnboarded(true); };
  const embedded = <EmbeddedCheckoutDialog open={embeddedOpen} onOpenChange={setEmbeddedOpen} plan={selection.plan} interval={selection.interval} />;

  // Editor preview without a sign-in stays open for building.
  if (IS_PREVIEW && !user && !loading) return <>{children}</>;
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/auth" replace />;

  if (access === "ok") return <>{children}</>;
  if (access === "choose") {
    const plans = ({ onBack, roleTitle }: { onBack: () => void; roleTitle: string | null }) => (
      <PaywallChoice onCheckout={startCheckout} onRedeemed={recheck} onSignOut={() => signOut()} onBack={onBack} roleTitle={roleTitle} />
    );
    return (
      <>
        <HiringOnboarding
          initialStep={onboarded ? "plans" : "hello"}
          onSkip={onboarded ? undefined : markOnboarded}
          onSignOut={() => signOut()}
          onDone={async (r) => { await stageProject(user.id, r); markOnboarded(); }}
          renderPlans={plans}
        />
        {embedded}
      </>
    );
  }
  if (access === "beta-ended") return <><BetaEnded userId={user.id} email={user.email} onCheckout={startCheckout} onSignOut={() => signOut()} />{embedded}</>;
  if (access === "error") {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm text-muted-foreground max-w-sm">{msg}</p>
        <div className="flex gap-2">
          <Button onClick={() => window.location.reload()}>Try again</Button>
          <Button variant="outline" onClick={() => signOut()}>Sign out</Button>
        </div>
      </div>
    );
  }
  return <Spinner label={access === "redirecting" ? "Taking you to checkout…" : undefined} />;
}
