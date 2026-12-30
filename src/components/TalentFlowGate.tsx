import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useTalentFlowAccess } from "@/hooks/useTalentFlowAccess";

/** Talent Flow pages open only for approved people; everyone else goes back to the Dashboard. */
export function TalentFlowGate({ children }: { children: ReactNode }) {
  const { allowed, checking } = useTalentFlowAccess();
  if (checking) return <div className="min-h-screen bg-background" />;
  if (!allowed) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}
