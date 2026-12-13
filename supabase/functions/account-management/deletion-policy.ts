export type DeletionContext = {
  memberCount: number;
  adminCount: number;
  isAdmin: boolean;
  hasUncancelledSubscription: boolean;
};

export type DeletionPlan = {
  deleteWorkspace: boolean;
  blockedReason: string | null;
};

export function deletionPlan(context: DeletionContext): DeletionPlan {
  const deleteWorkspace = context.memberCount === 1 && context.isAdmin;

  if (context.memberCount < 1) {
    return { deleteWorkspace: false, blockedReason: "We could not verify your workspace. Please refresh and try again." };
  }
  if (context.memberCount > 1 && context.isAdmin && context.adminCount <= 1) {
    return {
      deleteWorkspace: false,
      blockedReason: "Make another member an administrator before deleting your account, so your teammates can keep managing the workspace.",
    };
  }
  if (deleteWorkspace && context.hasUncancelledSubscription) {
    return {
      deleteWorkspace,
      blockedReason: "Cancel your workspace subscription in Billing first. Once cancellation is scheduled, you can delete your account here.",
    };
  }

  return { deleteWorkspace, blockedReason: null };
}
