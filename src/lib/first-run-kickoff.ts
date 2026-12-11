/** After signup, the first picked role becomes a project whose Agent starts on the first Dashboard visit. */
export type KickoffStatus = "pending" | "started" | "failed" | "seen";
export interface Kickoff {
  projectId: string; role: string; location: string | null; requestId: string;
  status: KickoffStatus; agentId?: string; error?: string;
}

const key = (uid: string) => `oslr_kickoff:${uid}`;

export function readKickoff(uid: string): Kickoff | null {
  try { const v = localStorage.getItem(key(uid)); return v ? (JSON.parse(v) as Kickoff) : null; } catch { return null; }
}
export function writeKickoff(uid: string, k: Kickoff) { localStorage.setItem(key(uid), JSON.stringify(k)); }

/** The plain request the Agent and the project search both run, e.g. "Hand Surgeon in Virginia". */
export function kickoffBrief(role: string, location: string | null): string {
  const r = role.trim();
  const loc = location?.trim();
  const base = loc ? `${r} in ${loc}` : r;
  return base.length >= 8 ? base : `${base} clinicians`;
}
