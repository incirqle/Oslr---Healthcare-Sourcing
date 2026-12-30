/**
 * The people behind any number on a Talent Flow report. Every card, chart
 * bar, ring slice and row opens this panel in place, so nobody has to hunt
 * for who a count is made of.
 */
import { useMemo } from "react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PersonAvatar } from "@/components/search/Avatars";
import { LinkedInBadge } from "@/components/company-intel/LinkedInBadge";
import { fmtMonth } from "@/components/company-intel/brief-utils";
import { fmtTenure, joinedOn, leftOn, moveOf, placeName, trainingStage, type FlowPerson } from "@/lib/talent-flow";
import { cn } from "@/lib/utils";

export type Dir = "joined" | "left";

export interface Selection {
  title: string;
  /** One line under the title: what these people have in common. */
  note?: string;
  dir: Dir;
  people: FlowPerson[];
  /** List them under the place they came from or went to. */
  byPlace?: boolean;
}

export function PeopleDrawer({ selection, onClose }: { selection: Selection | null; onClose: () => void }) {
  const groups = useMemo(() => {
    if (!selection) return [];
    if (!selection.byPlace) return [{ name: null as string | null, people: selection.people }];
    const m = new Map<string, FlowPerson[]>();
    for (const p of selection.people) {
      const name = placeName(p, selection.dir === "joined" ? "from" : "to") ?? "Not listed";
      m.set(name, [...(m.get(name) ?? []), p]);
    }
    return [...m.entries()].map(([name, people]) => ({ name, people })).sort((a, b) => b.people.length - a.people.length || a.name.localeCompare(b.name));
  }, [selection]);

  return (
    <Sheet open={!!selection} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[520px]">
        {selection && (
          <>
            <SheetHeader className="space-y-1 border-b border-border/70 px-6 pb-4 pt-6 text-left">
              <p className="flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                <span className={cn("h-2 w-2 rounded-full", selection.dir === "joined" ? "bg-primary" : "bg-[hsl(var(--flow-out))]")} />
                {selection.people.length} {selection.people.length === 1 ? "person" : "people"}
              </p>
              <SheetTitle className="pr-8 font-display text-[20px] font-semibold leading-tight tracking-[-0.01em] text-foreground">{selection.title}</SheetTitle>
              <SheetDescription className="text-[13.5px] leading-snug text-muted-foreground">{selection.note ?? "Everyone behind this number, newest first."}</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6">
              {selection.people.length === 0 && <p className="py-12 text-center text-[14px] text-muted-foreground">Nobody here in this time range.</p>}
              {groups.map((g) => (
                <section key={g.name ?? "all"}>
                  {g.name && (
                    <h3 className="sticky top-0 z-10 -mx-6 flex items-baseline justify-between gap-3 border-b border-border/60 bg-background/95 px-6 py-2.5 text-[13.5px] font-semibold text-foreground backdrop-blur">
                      <span className="min-w-0">{g.name}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{g.people.length}</span>
                    </h3>
                  )}
                  <ul>{g.people.map((p, i) => <PersonRow key={`${p.linkedin_profile_url ?? p.name}-${i}`} p={p} dir={selection.dir} />)}</ul>
                </section>
              ))}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

const Tag = ({ children, tone = "plain" }: { children: string; tone?: "in" | "plain" }) => (
  <span className={cn("inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-medium", tone === "in" ? "bg-primary/20 text-foreground" : "bg-muted text-muted-foreground")}>{children}</span>
);

/** One person: who they are, their role here, and the move that put them in this list. */
export function PersonRow({ p, dir }: { p: FlowPerson; dir: Dir }) {
  const role = dir === "joined" ? p.current_title : p.previous_title;
  const other = dir === "joined" ? p.previous_company : p.current_company;
  const otherRole = dir === "joined" ? p.previous_title : p.current_title;
  const move = moveOf(p);
  const training = dir === "joined" ? move === "homegrown" || p.place_kind === "training" : p.place_kind === "training";
  // What the facility's own directory says, shown only where it differs from the profile.
  const directoryTag = p.left_by === "directory" ? "Never closed out on their profile" : dir === "joined" && p.listed === false ? "Not on the directory" : dir === "left" && p.listed === true ? "Still on the directory" : null;
  return (
    <li className="flex items-start gap-3 border-b border-border/60 py-3 last:border-b-0">
      <PersonAvatar name={p.name} src={p.profile_picture_url} className="mt-0.5 h-10 w-10" textClassName="text-[12px]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold text-foreground">{p.name}</span>
            <LinkedInBadge href={p.linkedin_profile_url} size={16} label={`${p.name} profile`} />
          </span>
          <span className="shrink-0 text-[12.5px] tabular-nums text-muted-foreground">{fmtMonth(dir === "joined" ? joinedOn(p) : leftOn(p))}</span>
        </div>
        <p className="text-[13px] leading-snug text-foreground/85">{role ?? "–"}</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
          {dir === "joined"
            ? move === "homegrown" ? "Trained here" : move === "internal" ? "Already here" : other ? `From ${other}` : "Previous employer not listed"
            : other ? `Now at ${other}` : "New employer not listed"}
          {other && otherRole ? ` · ${otherRole}` : ""}
          {dir === "left" && p.tenure_months !== null ? ` · stayed ${fmtTenure(p.tenure_months)}` : ""}
        </p>
        {(training || directoryTag || (dir === "joined" && move !== "external")) && (
          <p className="mt-1.5 flex flex-wrap gap-1.5">
            {dir === "joined" && move === "homegrown" && <Tag tone="in">Stayed on after training</Tag>}
            {dir === "joined" && move === "internal" && <Tag>Changed title</Tag>}
            {training && otherRole && <Tag>{trainingStage(otherRole)}</Tag>}
            {directoryTag && <Tag>{directoryTag}</Tag>}
          </p>
        )}
      </div>
    </li>
  );
}
