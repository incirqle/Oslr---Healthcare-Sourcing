import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { billingRequest, money, type PlanOption } from "@/lib/settings-data";

export type CheckoutPlan = "starter" | "pro";
export type CheckoutInterval = "month" | "year";
export interface PlanSelection {
  plan: CheckoutPlan;
  interval: CheckoutInterval;
}

interface CatalogResponse {
  plans: PlanOption[];
}

/** Live Starter and Pro prices from Stripe, via the billing catalog. */
export function usePlanCatalog() {
  const [plans, setPlans] = useState<PlanOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    billingRequest<CatalogResponse>("catalog")
      .then((res) => {
        if (cancelled) return;
        const all = res.plans ?? [];
        const beta = all.find((p) => p.id === "beta");
        // Beta code holders see Starter at the flat early-user monthly price.
        setPlans(all.filter((p) => p.id === "starter" || p.id === "pro").map((p) =>
          p.id === "starter" && beta ? { ...p, prices: beta.prices, beta: true } as PlanOption : p));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [tick]);

  return { plans, loading: !plans && !failed, failed, retry: () => setTick((t) => t + 1) };
}

export function priceOf(plan: PlanOption | undefined, interval: CheckoutInterval) {
  return plan?.prices.find((p) => p.interval === interval) ?? null;
}

/** Format a plan's price for the chosen billing period, straight from Stripe amounts. */
export function planPriceLabel(plan: PlanOption | undefined, interval: CheckoutInterval): { main: string; sub: string } | null {
  const p = priceOf(plan, interval);
  if (!plan || p?.amount == null) return null;
  if (interval === "month") return { main: `${money(p.amount, p.currency)}/mo`, sub: "billed monthly" };
  return { main: `${money(p.amount / 12, p.currency)}/mo`, sub: `${money(p.amount, p.currency)} billed yearly` };
}

/** New buyers are pointed at Pro first. */
export const DEFAULT_SELECTION: PlanSelection = { plan: "pro", interval: "month" };

const AGENTS: Record<CheckoutPlan, { agents: string; matches: string }> = {
  starter: { agents: "1 active agent", matches: "10 a day" },
  pro: { agents: "4 per seat", matches: "25 a day" },
};

const PLAN_NAMES: Record<CheckoutPlan, string> = { starter: "Starter", pro: "Pro" };
const PLAN_LINES: Record<CheckoutPlan, string> = {
  starter: "For one recruiter filling a few roles.",
  pro: "For a team running several searches at once.",
};

/** Plain comparison rows for a plan, seats and credits from the live catalog. */
export function planRows(id: CheckoutPlan, option: PlanOption | undefined): { label: string; value: string }[] {
  if (!option) return [];
  return [
    { label: "Seats", value: option.seats === 1 ? "1 seat" : `Up to ${option.seats}` },
    { label: "Contact credits", value: id === "pro" ? `${option.monthlyCredits} per seat, monthly` : `${option.monthlyCredits} monthly` },
    { label: "Agents", value: AGENTS[id].agents },
    { label: "New matches", value: AGENTS[id].matches },
    { label: "Live sync", value: "Sheets, Excel, Slack" },
  ];
}

function priceFor(option: PlanOption | undefined, interval: CheckoutInterval) {
  const isBeta = !!(option as (PlanOption & { beta?: boolean }) | undefined)?.beta;
  if (isBeta) {
    const m = planPriceLabel(option, "month");
    return m && { main: m.main, sub: "Beta price, billed monthly" };
  }
  return planPriceLabel(option, interval);
}

function IntervalSwitch({ value, onChange, light }: { value: PlanSelection; onChange: (s: PlanSelection) => void; light?: boolean }) {
  return (
    <div className={cn("mx-auto flex w-fit items-center rounded-full p-1 text-sm", light ? "journey-chip" : "border border-border bg-muted/40")} role="group" aria-label="Billing period">
      {(["month", "year"] as const).map((iv) => (
        <button key={iv} type="button" onClick={() => onChange({ ...value, interval: iv })} aria-pressed={value.interval === iv}
          className={cn("rounded-full px-4 py-1.5 font-medium transition-colors",
            value.interval === iv ? (light ? "bg-foreground text-background" : "bg-primary text-primary-foreground") : "text-muted-foreground hover:text-foreground")}>
          {iv === "month" ? "Monthly" : "Yearly"}
        </button>
      ))}
    </div>
  );
}

/**
 * Plan cards in price order (Starter left, Pro right), Pro pre-selected and highlighted with a monthly / yearly switch.
 * Prices, seats and credit pools come from the live billing catalog, never hardcoded.
 * `compact` is the small picker inside the checkout window.
 */
export function PlanPicker({
  value,
  onChange,
  compact = false,
  className,
}: {
  value: PlanSelection;
  onChange: (sel: PlanSelection) => void;
  compact?: boolean;
  className?: string;
}) {
  const { plans, loading, failed, retry } = usePlanCatalog();
  const byId = useMemo(() => new Map((plans ?? []).map((p) => [p.id as CheckoutPlan, p])), [plans]);

  if (failed) {
    return (
      <div className={cn("flex items-center justify-center gap-3 rounded-xl border border-border p-4 text-sm text-muted-foreground", className)}>
        <span>Plan prices didn't load.</span>
        <button type="button" onClick={retry} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
          <RefreshCw className="h-3.5 w-3.5" /> Try again
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className={cn("flex items-center justify-center gap-2 rounded-xl border border-border p-8 text-sm text-muted-foreground", className)}>
        <Loader2 className="h-4 w-4 animate-spin" /> Loading plans…
      </div>
    );
  }

  if (compact) {
    return (
      <div className={cn("space-y-3", className)}>
        <IntervalSwitch value={value} onChange={onChange} />
        <div className="grid grid-cols-2 gap-3">
          {(["starter", "pro"] as const).map((id) => {
            const option = byId.get(id);
            const price = priceFor(option, value.interval);
            const selected = value.plan === id;
            return (
              <button key={id} type="button" onClick={() => onChange({ ...value, plan: id })} aria-pressed={selected}
                className={cn("rounded-2xl border p-3 text-left transition-all",
                  selected ? "border-primary bg-primary/10 shadow-[0_0_0_1px_hsl(var(--primary))]" : "border-border bg-card hover:border-primary/50")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-heading text-sm font-semibold">{PLAN_NAMES[id]}</span>
                  <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border", selected ? "border-primary bg-primary text-primary-foreground" : "border-border")} aria-hidden="true">
                    {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                </div>
                {price ? <p className="mt-1 text-base font-semibold tabular-nums">{price.main}<span className="ml-1.5 align-middle text-xs font-normal text-muted-foreground">{price.sub}</span></p>
                  : <p className="mt-1 text-sm text-muted-foreground">Price unavailable</p>}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("space-y-5", className)}>
      <IntervalSwitch value={value} onChange={onChange} light />
      <div className="grid gap-4 md:grid-cols-[1fr_1.2fr] md:items-stretch">
        {(["starter", "pro"] as const).map((id) => {
          const option = byId.get(id);
          const price = priceFor(option, value.interval);
          const selected = value.plan === id;
          const pro = id === "pro";
          return (
            <button key={id} type="button" onClick={() => onChange({ ...value, plan: id })} aria-pressed={selected}
              className={cn("relative flex flex-col rounded-3xl p-6 text-left transition-all duration-200",
                selected ? "journey-pro" : "journey-plan opacity-90 hover:opacity-100", pro && "md:p-7")}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className={cn("font-heading font-semibold", pro ? "text-2xl" : "text-xl")}>{PLAN_NAMES[id]}</span>
                    {pro && <span className="rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-background">Recommended</span>}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{PLAN_LINES[id]}</p>
                </div>
                <span className={cn("mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors",
                  selected ? "border-transparent bg-foreground text-background" : "border-border")} aria-hidden="true">
                  {selected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
              </div>
              {price ? (
                <p className="mt-5 font-heading tabular-nums tracking-tight">
                  <span className={cn("font-semibold", pro ? "text-4xl" : "text-3xl")}>{price.main.replace("/mo", "")}</span>
                  <span className="text-base text-muted-foreground">/mo</span>
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{price.sub}</span>
                </p>
              ) : <p className="mt-5 text-sm text-muted-foreground">Price unavailable</p>}
              <dl className="mt-5 divide-y divide-border/70 border-t border-border/70 text-sm">
                {planRows(id, option).map((r) => (
                  <div key={r.label} className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="text-muted-foreground">{r.label}</dt>
                    <dd className="text-right font-medium">{r.value}</dd>
                  </div>
                ))}
              </dl>
            </button>
          );
        })}
      </div>
    </div>
  );
}
