import { useState } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Loader2, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { brokeredPreviewStorage } from "@/integrations/supabase/previewAuthStorage";

type Props = {
  workspaceName: string;
  memberCount: number;
  adminCount: number;
  isAdmin: boolean;
};

async function errorMessage(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    if (body?.error) return body.error;
  }
  return error instanceof Error ? error.message : "We could not delete your account. Please try again.";
}

export function DeleteAccountPanel({ workspaceName, memberCount, adminCount, isAdmin }: Props) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deleteWorkspace = memberCount === 1 && isAdmin;
  const lastAdmin = memberCount > 1 && isAdmin && adminCount <= 1;

  const changeOpen = (next: boolean) => {
    if (busy) return;
    setOpen(next);
    if (!next) {
      setConfirmation("");
      setError(null);
    }
  };

  const deleteAccount = async () => {
    if (confirmation !== "DELETE" || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("account-management", {
        body: { confirmation },
      });
      if (invokeError) throw invokeError;
      if (data?.error) throw new Error(data.error);
      toast.success("Your account has been deleted");
      // The account no longer exists, so discard its local session directly.
      // Even a local-scope SDK sign-out attempts a logout request and gets a 403.
      const storage = brokeredPreviewStorage();
      const authHost = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split(".")[0];
      await storage?.removeItem(`sb-${authHost}-auth-token`);
      Object.keys(sessionStorage)
        .filter((key) => key.startsWith("oslr_access_ok:"))
        .forEach((key) => sessionStorage.removeItem(key));
      window.location.assign("/auth");
    } catch (caught) {
      setError(await errorMessage(caught));
      setBusy(false);
    }
  };

  return (
    <section className="pb-2">
      <div className="flex flex-wrap items-start justify-between gap-5 rounded-xl border border-destructive/20 bg-destructive/5 p-5 sm:p-6">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-destructive" />
            <h2 className="text-base font-semibold text-foreground">Delete your account</h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Permanently remove your sign-in and personal data. You can sign up again later with the same email.
            {deleteWorkspace
              ? ` Your one-person workspace, ${workspaceName}, and its projects and saved clinicians will be removed too.`
              : " Your shared workspace and its projects will stay with your teammates."}
          </p>
          {lastAdmin && (
            <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-foreground">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              Make another member an administrator first, so your teammates can keep managing the workspace.
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={lastAdmin}
          onClick={() => setOpen(true)}
        >
          Delete account
        </Button>
      </div>

      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete your account permanently?</DialogTitle>
            <DialogDescription className="leading-relaxed">
              This cannot be undone. {deleteWorkspace
                ? "Your workspace, projects, Agents and saved clinicians will also be permanently deleted."
                : "Only your account and access will be removed; your teammates' workspace will remain."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="delete-account-confirmation">Type DELETE to confirm</Label>
            <Input
              id="delete-account-confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              disabled={busy}
              placeholder="DELETE"
            />
          </div>
          {error && <p role="alert" className="text-sm leading-relaxed text-destructive">{error}</p>}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => changeOpen(false)} disabled={busy}>
              Keep my account
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={confirmation !== "DELETE" || busy}
              onClick={deleteAccount}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              {busy ? "Deleting account" : "Delete permanently"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
