/** OAuth failures are public advice, never a claim that an email/account exists. */
export function describeOAuthFailure(code: string, description = ""): string {
  const text = `${code} ${description}`;
  if (/access_denied|cancelled|canceled|user_denied/i.test(text)) {
    return "Google sign-in was cancelled. Please try again when you're ready.";
  }
  if (/expired|otp_expired|flow_state_not_found|flow_state_expired|bad_code_verifier|invalid_grant/i.test(text)) {
    return "That sign-in link expired or has already been used. Please start sign-in again.";
  }
  if (/429|too_many_requests|over_request_rate_limit|rate.?limit/i.test(text)) {
    return "Too many sign-in attempts. Please wait a minute and try again.";
  }
  return "We couldn't complete sign-in. Please try again. If you already have an account, use the same sign-in method as before.";
}

const ERROR_KEYS = ["error", "error_code", "error_description", "error_uri"];

export function readAuthCallbackError(href: string): { message: string; cleanUrl: string } | null {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const source = ERROR_KEYS.some((key) => hash.has(key)) ? hash : url.searchParams;
  if (!ERROR_KEYS.some((key) => source.has(key))) return null;
  const message = describeOAuthFailure(
    source.get("error_code") || source.get("error") || "unknown",
    source.get("error_description") || "",
  );
  for (const key of [...ERROR_KEYS, "state", "trace_id"]) {
    hash.delete(key);
    url.searchParams.delete(key);
  }
  url.hash = hash.toString();
  return { message, cleanUrl: `${url.pathname}${url.search}${url.hash}` };
}

/** Only the auth service response may establish a duplicate; never look up emails. */
export function isObfuscatedDuplicate(user: { identities?: unknown[] } | null, session: unknown): boolean {
  return !session && user?.identities?.length === 0;
}

export function authReturnUrl(origin: string, invite: string | null): string {
  const url = new URL("/auth", origin);
  if (invite) url.searchParams.set("invite", invite);
  return url.toString();
}

const INVITE_KEY = "oslr-pending-invite";
export function rememberInvite(token: string): void {
  try { sessionStorage.setItem(INVITE_KEY, token); } catch { /* Callback URL also preserves it. */ }
}
export function pendingInvite(): string | null {
  try { return sessionStorage.getItem(INVITE_KEY); } catch { return null; }
}
export function clearPendingInvite(): void {
  try { sessionStorage.removeItem(INVITE_KEY); } catch { /* Storage can be unavailable. */ }
}