import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Search, Users, FolderKanban, Download, Eye, EyeOff, Check, Mail } from "lucide-react";
import oslrWordmark from "@/assets/oslr-wordmark.svg";
import oslrLogo from "@/assets/oslr-logo.svg";
import { toast } from "sonner";
import { lovable } from "@/integrations/lovable/index";
import { describeAuthError } from "@/lib/auth-errors";
import { useAuth } from "@/hooks/useAuth";
import { authReturnUrl, clearPendingInvite, describeOAuthFailure, isObfuscatedDuplicate, pendingInvite, readAuthCallbackError, rememberInvite } from "@/lib/auth-flow";

const features = [
  { icon: Search, title: "AI-Powered Search", desc: "Find healthcare professionals with natural language queries" },
  { icon: Users, title: "Candidate Management", desc: "Track and manage your recruiting pipeline in one place" },
  { icon: FolderKanban, title: "Project Organization", desc: "Organize candidates into hiring projects by role" },
  { icon: Download, title: "CSV Export", desc: "Export saved clinicians and contact details from your projects" },
];

export default function Auth() {
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("invite") || pendingInvite();
  const SIGNUPS_DISABLED = false;
  const [isSignUp, setIsSignUp] = useState(searchParams.get("mode") === "signup" || !!inviteToken);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [inviteInfo, setInviteInfo] = useState<{ email: string; companyName: string } | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteRetry, setInviteRetry] = useState(0);
  const accepting = useRef<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const failure = readAuthCallbackError(window.location.href);
    if (!failure) return;
    setAuthError(failure.message);
    window.history.replaceState(window.history.state, "", failure.cleanUrl);
  }, []);

  // Resolve invite token through a locked-down lookup: it reveals only the
  // invited email and team name for that exact token.
  useEffect(() => {
    if (!inviteToken) return;
    rememberInvite(inviteToken);
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase.rpc("get_invite_by_token", { _token: inviteToken });
        if (cancelled) return;
        const invite = Array.isArray(data) ? data[0] : null;
        if (error) { setAuthError("We couldn't load your invitation. Please try again shortly."); return; }
        if (!invite || invite.accepted) { setAuthError("This invitation is no longer available. Ask your team admin for a new link, or sign in to your existing account."); return; }
        setInviteInfo({ email: invite.email, companyName: invite.company_name ?? "your team" });
        setEmail(invite.email);
      } catch {
        if (!cancelled) setAuthError("We couldn't load your invitation. Please try again shortly.");
      }
    })();
    return () => { cancelled = true; };
  }, [inviteToken]);

  // Already signed in (including the return trip from Google): go into the app.
  const { user, loading: authLoading, signOut } = useAuth();
  useEffect(() => {
    if (authLoading || !user) return;
    const pending = inviteToken;
    if (!pending) { navigate("/dashboard", { replace: true }); return; }
    const key = `${user.id}:${pending}:${inviteRetry}`;
    if (accepting.current === key) return;
    accepting.current = key;
    setInviteError(null);
    setLoading(true);
    (async () => {
      try {
        const { error } = await supabase.rpc("accept_workspace_invite", { _token: pending });
        if (error) { setInviteError(error.message); return; }
        clearPendingInvite();
        window.location.assign("/settings?tab=team");
      } catch {
        setInviteError("We couldn't join your team just now. Your invitation is saved; please try again.");
      } finally { setLoading(false); }
    })();
  }, [user?.id, authLoading, navigate, inviteToken, inviteRetry]);

  const handleGoogle = async () => {
    setLoading(true);
    setAuthError(null);
    if (inviteToken) rememberInvite(inviteToken);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: authReturnUrl(window.location.origin, inviteToken),
      });
      if (result.error) {
        setAuthError(describeOAuthFailure(result.error.message ?? "unknown"));
        return;
      }
      // AuthProvider owns navigation after the session is established. Both tabs
      // deliberately use this same call: Google handles existing and new users.
      if (result.redirected) return;
    } catch {
      setAuthError("Google sign-in couldn't connect. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthError(null);
    const normalizedEmail = email.trim();
    if (inviteToken) rememberInvite(inviteToken);

    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            emailRedirectTo: authReturnUrl(window.location.origin, inviteToken),
            data: {
              full_name: fullName,
              ...(inviteToken ? { invite_token: inviteToken } : {}),
            },
          },
        });
        if (error) throw error;
        if (isObfuscatedDuplicate(data.user, data.session)) {
          setIsSignUp(false);
          setAuthError("If you already have an account with this email, sign in or continue with Google if that's how you joined. Otherwise, check your inbox for a confirmation link.");
          return;
        }
        if (!data.session) setSentTo(normalizedEmail);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (error) throw error;
      }
    } catch (error: unknown) {
      const advice = describeAuthError(error instanceof Error ? error.message : "We couldn't connect. Please try again.", password.length);
      setAuthError(advice.message);
      if (advice.showSignIn) setIsSignUp(false);
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    const domain = sentTo.split("@")[1]?.toLowerCase() ?? "";
    const inbox = /gmail|googlemail/.test(domain) ? { label: "Open Gmail", href: "https://mail.google.com/mail/u/0/#search/from%3Aoslr" }
      : /outlook|hotmail|live|msn/.test(domain) ? { label: "Open Outlook", href: "https://outlook.live.com/mail/" }
      : /yahoo/.test(domain) ? { label: "Open Yahoo Mail", href: "https://mail.yahoo.com" } : null;
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-6">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-lg">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-primary/15">
            <Mail className="h-8 w-8 text-primary" />
          </div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Check your inbox</h1>
          <p className="mt-3 text-muted-foreground">We sent a confirmation link to</p>
          <p className="mt-1 font-semibold text-foreground break-all">{sentTo}</p>
          <p className="mt-4 text-sm text-muted-foreground">
            Click the link in that email to activate your account{inviteToken ? " and join your team" : ""}. Then you'll pick your plan or enter an invite code. It can take a minute, so check your spam folder too.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            {inbox && (
              <Button asChild size="lg"><a href={inbox.href} target="_blank" rel="noreferrer">{inbox.label}</a></Button>
            )}
            <Button
              variant="outline"
              disabled={resending}
              onClick={async () => {
                setResending(true);
                try {
                  const { error } = await supabase.auth.resend({ type: "signup", email: sentTo, options: { emailRedirectTo: authReturnUrl(window.location.origin, inviteToken) } });
                  if (error) toast.error("We couldn't resend just now. Please wait a minute and try again.");
                  else toast.success("Sent again. Check your inbox.");
                } catch { toast.error("We couldn't resend just now. Please try again."); }
                finally { setResending(false); }
              }}
            >
              {resending ? "Sending..." : "Resend confirmation email"}
            </Button>
            <button type="button" className="text-sm text-muted-foreground underline-offset-4 hover:underline" onClick={() => setSentTo(null)}>
              Used the wrong email? Go back
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-background">
      {/* Left panel - Feature highlights */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-[hsl(222,47%,11%)] via-[hsl(222,47%,14%)] to-[hsl(199,89%,20%)]">
        {/* Subtle grid pattern */}
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `radial-gradient(circle at 1px 1px, hsl(199 89% 48% / 0.4) 1px, transparent 0)`,
            backgroundSize: "32px 32px",
          }}
        />
        {/* Glow accent */}
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-primary/10 blur-[120px]" />

        <div className="relative z-10 flex flex-col justify-center px-12 xl:px-16">
          <div className="flex items-center gap-3 mb-10">
            <img src={oslrWordmark} alt="Oslr" className="h-6" />
          </div>

          <h2 className="text-3xl xl:text-4xl font-bold font-display text-white leading-tight mb-3">
            Smarter{" "}
            <span className="bg-gradient-to-r from-primary via-emerald-400 to-teal-400 bg-clip-text text-transparent">
              healthcare talent sourcing
            </span>
          </h2>
          <p className="text-[hsl(213,31%,70%)] text-base mb-10 max-w-md">
            The modern recruiting platform built for healthcare staffing teams. Find nurses, doctors, and specialists with AI-powered search.
          </p>

          <div className="space-y-5">
            {features.map((f) => (
              <div key={f.title} className="flex items-start gap-3.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[hsl(222,47%,18%)] border border-[hsl(222,30%,22%)]">
                  <f.icon className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white">{f.title}</p>
                  <p className="text-xs text-[hsl(213,31%,55%)] mt-0.5">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel - Auth form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8">
        <div className="w-full max-w-sm">
          <div className="flex items-center justify-center mb-8 lg:hidden">
            <img src={oslrLogo} alt="Oslr" className="h-16 w-16 rounded-2xl" />
          </div>

          {inviteInfo && (
            <div className="mb-4 rounded-lg border border-primary/30 bg-primary/10 p-3 text-center">
              <p className="text-sm text-foreground">
                You've been invited to join <strong>{inviteInfo.companyName}</strong>
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Sign up with {inviteInfo.email} to accept
              </p>
            </div>
          )}

          {authError && <div role="alert" className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground">{authError}</div>}
          {user && inviteToken ? (
            <Card className="border-border/60 shadow-lg">
              <CardHeader><CardTitle className="text-xl">Join your team</CardTitle><CardDescription>Signed in as {user.email}</CardDescription></CardHeader>
              <CardContent className="space-y-3">
                {inviteError ? <>
                  <p role="alert" className="text-sm text-foreground">{inviteError}</p>
                  <Button className="w-full" onClick={() => setInviteRetry((n) => n + 1)} disabled={loading}>Try joining again</Button>
                  <Button variant="outline" className="w-full" onClick={async () => { await signOut(); accepting.current = null; setInviteError(null); }}>Use a different account</Button>
                  <Button variant="ghost" className="w-full" onClick={() => { clearPendingInvite(); navigate("/dashboard", { replace: true }); }}>Continue without joining</Button>
                </> : <p role="status" className="text-sm text-muted-foreground">Joining your team…</p>}
              </CardContent>
            </Card>
          ) : <>
          {!SIGNUPS_DISABLED && (
            <div className="mb-4 grid grid-cols-2 rounded-xl border border-border bg-muted/40 p-1" role="tablist">
              {[{ v: false, l: "Sign in" }, { v: true, l: "Create account" }].map((t) => (
                <button
                  key={t.l}
                  type="button"
                  role="tab"
                  aria-selected={isSignUp === t.v}
                  disabled={loading}
                  onClick={() => { setIsSignUp(t.v); setAuthError(null); }}
                  className={`h-11 rounded-lg text-base font-semibold transition-colors ${isSignUp === t.v ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {t.l}
                </button>
              ))}
            </div>
          )}
          <Card className="shadow-lg border-border/60">
            <CardHeader className="text-center pb-4">
              <CardTitle className="font-display text-xl">{isSignUp ? "Create an account" : "Welcome back"}</CardTitle>
              <CardDescription className="text-xs">
                {isSignUp
                  ? "Start sourcing healthcare professionals"
                  : "Sign in to your recruiting platform"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {isSignUp && (
                  <div className="space-y-1.5">
                    <Label htmlFor="name" className="text-sm font-medium">Full name</Label>
                    <Input
                      id="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Dr. Jane Smith"
                      required
                      autoComplete="name"
                      className="h-11 text-base"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-sm font-medium">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@hospital.com"
                    required
                    autoComplete="email"
                    className="h-11 text-base"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-sm font-medium">Password</Label>
                    {!isSignUp && (
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline"
                        onClick={async () => {
                          if (!email) {
                            document.getElementById("email")?.focus();
                            return toast("Type your email above, then tap \"Forgot password?\" again.");
                          }
                          try {
                            const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
                              redirectTo: `${window.location.origin}/reset-password`,
                            });
                            if (error) { setAuthError(describeAuthError(error.message, 0).message); return; }
                            toast.success("Check your email for a link to reset your password.");
                          } catch { setAuthError("We couldn't send your reset link. Please check your connection and try again."); }
                        }}
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isSignUp ? "At least 6 characters" : "Your password"}
                      minLength={6}
                      required
                      autoComplete={isSignUp ? "new-password" : "current-password"}
                      className="h-11 pr-16 text-base"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  {isSignUp && (() => {
                    const p = password;
                    let s = 0;
                    if (p.length >= 6) s++;
                    if (p.length >= 10) s++;
                    if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
                    if (/\d/.test(p)) s++;
                    if (/[^A-Za-z0-9]/.test(p)) s++;
                    const level = p.length === 0 ? 0 : p.length < 6 ? 1 : s <= 2 ? 2 : s <= 3 ? 3 : 4;
                    const labels = ["", "Too short", "Fair", "Good", "Strong"];
                    const colors = ["bg-muted", "bg-destructive", "bg-orange-500", "bg-yellow-500", "bg-primary"];
                    const texts = ["text-muted-foreground", "text-destructive", "text-orange-500", "text-yellow-600", "text-primary"];
                    return (
                      <div className="space-y-1.5 pt-0.5" aria-live="polite">
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((i) => (
                            <div key={i} className={`h-1.5 rounded-full transition-colors duration-200 ${i <= level ? colors[level] : "bg-muted"}`} />
                          ))}
                        </div>
                        <p className={`flex items-center gap-1.5 text-sm ${texts[level]}`}>
                          {level >= 2 && <Check className="h-4 w-4" />}
                          {level === 0
                            ? "Use 6 or more characters"
                            : level === 1
                              ? `Too short, ${6 - p.length} more character${6 - p.length === 1 ? "" : "s"}`
                              : level < 4
                                ? `${labels[level]}, add numbers, symbols or capitals to make it stronger`
                                : "Strong password"}
                        </p>
                      </div>
                    );
                  })()}
                </div>
                <Button type="submit" className="w-full h-11 text-base" disabled={loading}>
                  {loading ? "Loading..." : isSignUp ? "Create account" : "Sign in"}
                </Button>
              </form>
              <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
                <div className="h-px flex-1 bg-border" />or<div className="h-px flex-1 bg-border" />
              </div>
              <Button type="button" variant="outline" className="google-sign-in w-full h-11" onClick={handleGoogle} disabled={loading}>
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" className="shrink-0" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
                Continue with Google
              </Button>
              <p className="mt-3 text-center text-xs text-muted-foreground">
                By continuing you agree to the <a href="/terms" className="text-primary hover:underline">Terms of Service</a> and <a href="/privacy" className="text-primary hover:underline">Privacy Policy</a>.
              </p>
              <div className="mt-4 text-center text-xs text-muted-foreground">
                {SIGNUPS_DISABLED ? (
                  <span>New sign-ups are currently closed.</span>
                ) : (
                  <>
                    {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
                    <button
                      onClick={() => setIsSignUp(!isSignUp)}
                      className="text-primary hover:underline font-medium"
                    >
                      {isSignUp ? "Sign in" : "Sign up"}
                    </button>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
          </>}
        </div>
      </div>
    </div>
  );
}
