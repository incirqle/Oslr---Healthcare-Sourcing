import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { FolderPlus, Search, Sparkles, Phone, BookOpen, ArrowRight, Users, Coins } from "lucide-react";

const steps = [
  { n: 1, tint: "tint-mint", icon: Search, title: "Find clinicians", body: "Doctors, nurses and allied health", to: "/search", cta: "Start a search" },
  { n: 2, tint: "tint-teal", icon: FolderPlus, title: "Review and save clinicians", body: "Open a profile, check how each person matches your criteria and save the best fits.", to: "/projects", cta: "Open projects" },
  { n: 3, tint: "tint-sky", icon: Phone, title: "Get contact info", body: "Work email, personal email and mobile phone", to: "/search", cta: "Find contacts" },
  { n: 4, tint: "tint-amber", icon: Sparkles, title: "Launch an Agent", body: "Let an Agent keep sourcing for a role every day and send you new matches.", to: "/agents", cta: "Meet Agents" },
];

const guides = [
  { title: "Getting started", to: "/resources/getting-started", icon: BookOpen },
  { title: "Writing good searches", to: "/resources/best-practices/writing-good-searches", icon: Search },
  { title: "How credits work", to: "/resources/credits", icon: Coins },
  { title: "Inviting your team", to: "/resources/team-and-seats", icon: Users },
];

export function FirstRunGuide() {
  return (
    <section aria-label="Start here" className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <p className="text-sm font-semibold text-foreground">Start here</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight font-display text-foreground">Your first hire, in four steps</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2">
          {steps.map((s, i) => (
            <li key={s.n} className="rise" style={{ ["--i" as string]: i }}>
              <Link to={s.to} className="press lift group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border/70 bg-card p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className={`absolute inset-x-0 top-0 h-1 ${s.tint}`} />
                <div className="flex items-center justify-between">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${s.tint}`}><s.icon className="h-5 w-5" /></span>
                  <span className="font-display text-4xl font-bold leading-none text-muted-foreground/30 tabular-nums">0{s.n}</span>
                </div>
                <p className="mt-4 font-display text-[16px] font-semibold text-foreground">{s.title}</p>
                <p className="mt-1 flex-1 text-sm text-muted-foreground">{s.body}</p>
                <span className={`mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold ${s.tint} self-start rounded-full px-3 py-1`}>
                  {s.cta} <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
      <div className="lg:border-l lg:border-border lg:pl-6">
        <p className="text-sm font-semibold text-foreground">Guides</p>
        <h2 className="mt-1 text-xl font-semibold font-display text-foreground">Learn the basics</h2>
        <ul className="mt-4 space-y-2">
          {guides.map((g) => (
            <li key={g.to}>
              <Link to={g.to} className="group flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <g.icon className="h-4 w-4 text-foreground" />
                <span className="flex-1 text-sm text-foreground">{g.title}</span>
                <ArrowRight className="h-3.5 w-3.5 text-foreground" />
              </Link>
            </li>
          ))}
        </ul>
        <Button asChild variant="outline" className="mt-3"><Link to="/resources">All resources <ArrowRight /></Link></Button>
      </div>
    </section>
  );
}

export const STARTER_PROMPTS = [
  "Pain management physicians in Arizona",
  "ICU nurses in Dallas with 5+ years",
  "Orthopedic surgeons near Denver",
  "Physical therapists in Florida",
];
