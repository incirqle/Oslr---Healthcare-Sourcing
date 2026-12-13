import { assertEquals } from "jsr:@std/assert";
import { deletionPlan } from "./deletion-policy.ts";

const base = {
  memberCount: 1,
  adminCount: 1,
  isAdmin: true,
  hasUncancelledSubscription: false,
};

Deno.test("a sole administrator deletes their account and one-person workspace", () => {
  assertEquals(deletionPlan(base), { deleteWorkspace: true, blockedReason: null });
});

Deno.test("a one-person workspace with an uncancelled subscription cannot be deleted", () => {
  const plan = deletionPlan({ ...base, hasUncancelledSubscription: true });
  assertEquals(plan.deleteWorkspace, true);
  assertEquals(plan.blockedReason, "Cancel your workspace subscription in Billing first. Once cancellation is scheduled, you can delete your account here.");
});

Deno.test("the only administrator cannot strand a shared workspace", () => {
  const plan = deletionPlan({ ...base, memberCount: 3 });
  assertEquals(plan.deleteWorkspace, false);
  assertEquals(plan.blockedReason, "Make another member an administrator before deleting your account, so your teammates can keep managing the workspace.");
});

Deno.test("an administrator can leave when another administrator remains", () => {
  assertEquals(
    deletionPlan({ ...base, memberCount: 3, adminCount: 2 }),
    { deleteWorkspace: false, blockedReason: null },
  );
});

Deno.test("a non-admin member deletes only their own account", () => {
  assertEquals(
    deletionPlan({ ...base, memberCount: 3, adminCount: 1, isAdmin: false }),
    { deleteWorkspace: false, blockedReason: null },
  );
});
