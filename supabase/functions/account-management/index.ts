import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { deletionPlan } from "./deletion-policy.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

async function hasUncancelledSubscription(companyId: string): Promise<boolean> {
  const keys = [...new Set([
    Deno.env.get("STRIPE_OSLR_SECRET_KEY"),
    Deno.env.get("STRIPE_SECRET_KEY"),
  ].filter((key): key is string => Boolean(key)))];

  for (const key of keys) {
    const stripe = new Stripe(key, { apiVersion: "2025-08-27.basil" });
    const customers = await stripe.customers.search({
      query: `metadata['company_id']:'${companyId}'`,
      limit: 10,
    });
    for (const customer of customers.data) {
      const subscriptions = await stripe.subscriptions.list({
        customer: customer.id,
        status: "all",
        limit: 100,
      });
      if (subscriptions.data.some((subscription) =>
        ["active", "trialing", "past_due"].includes(subscription.status) &&
        !subscription.cancel_at_period_end
      )) return true;
    }
  }
  return false;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const db = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return json({ error: "Please sign in again." }, 401);

    const parsed = z.object({ confirmation: z.literal("DELETE") }).safeParse(
      await req.json().catch(() => null),
    );
    if (!parsed.success) return json({ error: "Type DELETE to confirm account deletion." }, 400);

    const userId = auth.user.id;
    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("company_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (profileError) throw profileError;

    let deleteWorkspace = false;
    if (profile?.company_id) {
      const companyId = profile.company_id as string;
      const [{ count: memberCount, error: membersError }, { count: adminCount, error: adminsError }, { data: isAdmin, error: roleError }] = await Promise.all([
        db.from("profiles").select("user_id", { count: "exact", head: true }).eq("company_id", companyId),
        db.from("user_roles").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("role", "admin"),
        db.rpc("has_company_role", { _user_id: userId, _company_id: companyId, _role: "admin" }),
      ]);
      if (membersError || adminsError || roleError) throw membersError ?? adminsError ?? roleError;

      const initialPlan = deletionPlan({
        memberCount: memberCount ?? 0,
        adminCount: adminCount ?? 0,
        isAdmin: isAdmin === true,
        hasUncancelledSubscription: false,
      });
      if (initialPlan.blockedReason) return json({ error: initialPlan.blockedReason }, 409);

      const subscriptionNeedsCancellation = initialPlan.deleteWorkspace
        ? await hasUncancelledSubscription(companyId)
        : false;
      const plan = deletionPlan({
        memberCount: memberCount ?? 0,
        adminCount: adminCount ?? 0,
        isAdmin: isAdmin === true,
        hasUncancelledSubscription: subscriptionNeedsCancellation,
      });
      if (plan.blockedReason) return json({ error: plan.blockedReason }, 409);
      deleteWorkspace = plan.deleteWorkspace;

      const { error: deleteUserError } = await db.auth.admin.deleteUser(userId);
      if (deleteUserError) throw deleteUserError;

      let workspaceDeleted = false;
      if (deleteWorkspace) {
        const { error: workspaceError } = await db.from("companies").delete().eq("id", companyId);
        if (workspaceError) {
          // The account is already gone, so return success and let the person sign up again.
          // Keep the cleanup failure private for operational follow-up.
          console.error("Account deleted but workspace cleanup failed", { companyId, message: workspaceError.message });
        } else {
          workspaceDeleted = true;
        }
      }
      return json({ ok: true, workspace_deleted: workspaceDeleted });
    }

    const { error: deleteUserError } = await db.auth.admin.deleteUser(userId);
    if (deleteUserError) throw deleteUserError;
    return json({ ok: true, workspace_deleted: false });
  } catch (error) {
    console.error("Account deletion failed", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "We could not delete your account. Nothing was changed; please try again." }, 500);
  }
});
