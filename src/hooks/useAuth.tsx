import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

interface AuthContextType {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  loading: true,
  signOut: async () => {},
});

/** Drop every trace of a login the server no longer accepts. */
async function clearLocalLogin() {
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith("oslr_access_ok:")).forEach((k) => sessionStorage.removeItem(k));
  } catch { /* ignore */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const currentUserId = useRef<string | null>(null);
  useEffect(() => { currentUserId.current = session?.user.id ?? null; }, [session]);

  useEffect(() => {
    let disposed = false;
    let revision = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const applyVerifiedSession = async (candidate: Session | null, version: number) => {
      try {
        if (candidate) {
          const { data, error } = await supabase.auth.getUser();
          if (disposed || version !== revision) return;
          if (error || !data.user || data.user.id !== candidate.user.id) {
            await clearLocalLogin();
            if (!disposed && version === revision) setSession(null);
            return;
          }
        }
        if (!disposed && version === revision) setSession(candidate);
      } catch {
        // Network/storage failures must not leave the sign-in screen spinning.
        if (!disposed && version === revision) setSession(null);
      } finally {
        if (!disposed && version === revision) setLoading(false);
      }
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, candidate) => {
      if (event === "INITIAL_SESSION") return; // Initial load is verified below.
      const version = ++revision;
      if (!candidate) { setSession(null); setLoading(false); return; }
      // A token refresh for the same person (e.g. coming back to the tab) must not
      // blank the app: that unmounts open pages and loses search results.
      if (currentUserId.current !== candidate.user.id) setLoading(true);
      // Do not call another auth method inside the SDK's locked event callback.
      const timer = setTimeout(() => {
        timers.delete(timer);
        void applyVerifiedSession(candidate, version);
      }, 0);
      timers.add(timer);
    });
    const initialVersion = revision;
    (async () => {
      try {
        const { data: { session: stored } } = await supabase.auth.getSession();
        if (!disposed && initialVersion === revision) await applyVerifiedSession(stored, initialVersion);
      } catch {
        if (!disposed && initialVersion === revision) { setSession(null); setLoading(false); }
      }
    })();

    return () => {
      disposed = true;
      timers.forEach(clearTimeout);
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    await clearLocalLogin();
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{ session, user: session?.user ?? null, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
