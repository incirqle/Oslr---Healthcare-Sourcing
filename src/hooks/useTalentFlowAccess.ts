import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

/**
 * Talent Flow is open only to approved people. The answer comes from the
 * server; this only decides what to show. Reports and pulls are refused
 * server-side for everyone else.
 */
export function useTalentFlowAccess() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["talent_flow_access", user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("has_talent_flow_access");
      if (error) throw error;
      return data === true;
    },
  });
  return { allowed: q.data === true, checking: !!user?.id && q.isPending };
}
