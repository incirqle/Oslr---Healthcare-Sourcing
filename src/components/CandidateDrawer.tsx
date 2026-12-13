import { normalizeDomain, resolveCompanyDomain } from "@/lib/company-domains";
import { normalizeProfileText } from "@/lib/profile-text";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DoctorIntelTab } from "@/components/DoctorIntelTab";
import { ResearchProfileCard, type ResearchProfile } from "@/components/research/ResearchProfileCard";
import { isDoctor, useDoctorIntel } from "@/lib/doctorIntel";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Copy,
  GraduationCap,
  Languages as LanguagesIcon,
  Lock,
  Mail,
  Maximize2,
  MessageCircle,
  Minimize2,
  Phone,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { ContactEnrichPanel } from "@/components/ContactEnrichPanel";
import { useContactEnrich } from "@/hooks/useContactEnrich";
import { cn } from "@/lib/utils";
import { FitPill } from "@/components/search/FitPill";
import { CompanyIntelCard } from "@/components/CompanyIntelCard";
import { useCandidateFits, useSetCandidateFit } from "@/hooks/useCandidateFit";
import { useDrawerSize } from "@/hooks/useDrawerSize";
import {
  useCandidateNotes,
  useAddCandidateNote,
  useDeleteCandidateNote,
} from "@/hooks/useCandidateNotes";
import type { ParsedFilters } from "@/components/search/FilterReview";
import { buildMatchChips } from "@/components/search/match-chips";
import type { CandidateCriterionResult } from "@/components/search/SearchResults";
import { collectHighlightTerms, highlightText } from "@/components/search/highlight";
import {
  cleanDisplayName,
  formatDateLabelSmart,
  formatDegree,
  formatExperienceDuration,
  formatRoleRange,
  formatSalary,
  getAvatarToneClass,
  getInitials,
  LinkedInMark,
  normalizeLinkedInUrl,
  renderNamedValue,
  toStringArray,
  toTitleCase,
} from "@/components/search/candidate-ui";
import { OrgLogo, PersonAvatar } from "@/components/search/Avatars";
import {
  deriveAchievements,
  formatMonths,
  groupExperienceByCompany,
  isPromotion,
  type ExperienceEntryLike,
} from "@/components/search/candidate-insights";
import { ExportMenu } from "@/components/ExportMenu";
import type { AnyCandidate } from "@/lib/candidate-export-adapter";
import { hasUsableProfileEnrichment } from "@/lib/profile-enrichment";


export interface CandidateDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId?: string;
  /** Row id in `candidates` when this person is already saved — enrichment
   *  results are written back onto that row so they are never re-purchased. */
  savedContactId?: string | null;
  candidate: {
    id: string;
    full_name: string;
    title: string | null;
    current_employer: string | null;
    location: string | null;
    linkedin_url: string | null;
    email: string | null;
    phone?: string | null;
    skills: string[] | null;
    avg_tenure_months: number | null;
    notes?: string | null;
    profile_pic_url?: string | null;
    inferred_salary?: string | null;
    years_experience?: number | null;
    active_practice_years?: number | null;
    clinical_experience_years?: number | null;
    clinical_experience_since?: string | null;
    training_years?: number | null;
    experience_basis?: string;
    experience_evidence?: string | null;
    clinical_skills?: string[];
    has_contact_info?: boolean;
    summary?: string | null;
    industry?: string | null;
    raw?: Record<string, unknown>;
  } | null;
  isSaved?: boolean;
  isSavingCandidate?: boolean;
  onSaveCandidate?: (contact?: { email: string | null; phone: string | null }) => Promise<void> | void;
  onAddToCampaign?: () => void;
  /** Filters from the active search — used for query-aware highlighting + match chips. */
  filters?: ParsedFilters;
  /** Prev/next navigation through the visible result list. */
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
}

interface EnrichedData {
  full_name: string;
  job_title: string;
  job_company_name: string;
  location_locality: string;
  location_region: string;
  linkedin_url: string;
  work_email: string;
  personal_emails: string[];
  mobile_phone: string;
  phone_numbers: string[];
  skills: string[];
  summary: string;
  certifications: string[];
  research_profile?: ResearchProfile | null;
  inferred_salary?: string;
  profile_pic_url?: string;
  inferred_years_experience?: number;
  experience: {
    title: { name: string } | null;
    company: { name: string; website?: string | null; linkedin_url?: string | null } | null;
    start_date: string;
    end_date: string | null;
    is_primary: boolean;
    summary?: string | null;
    location_names?: string[] | null;
  }[];
  education: {
    school: { name: string; website?: string | null; linkedin_url?: string | null } | null;
    degrees: string[];
    majors: string[];
    start_date: string;
    end_date: string | null;
    summary?: string | null;
  }[];
  languages?: ({ name: string } | string)[];
}

export interface ExperienceEntry {
  title: string | null;
  company: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  logoDomain: string | null;
  /** Provider logo URL (Crustdata). Preferred over the domain lookup. */
  logoUrl: string | null;
  location: string | null;
  summary: string | null;
  salary: string | null;
}

export interface EducationEntry {
  school: string | null;
  degree: string | null;
  major: string | null;
  startDate: string | null;
  endDate: string | null;
  logoDomain: string | null;
  /** Provider logo URL (Crustdata). Preferred over the domain lookup. */
  logoUrl: string | null;
  summary: string | null;
}



function SectionHeading({ label }: { label: string }) {
  return <h3 className="text-[14px] font-semibold uppercase tracking-[0.5px] text-ui-text-muted">{label}</h3>;
}

function getRawArray<T = Record<string, unknown>>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function extractDomain(...candidates: (string | null | undefined)[]): string | null {
  for (const raw of candidates) {
    if (!raw || typeof raw !== "string") continue;
    let s = raw.trim();
    if (!s) continue;
    s = s.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
    // Strip linkedin company/school url paths
    if (s.startsWith("linkedin.com/")) continue;
    const host = s.split("/")[0].split("?")[0];
    if (host && host.includes(".")) return host.toLowerCase();
  }
  return null;
}

const SCHOOL_DOMAINS: Record<string, string> = {
  newyorkuniversity: "nyu.edu", harvarduniversity: "harvard.edu", harvardmedicalschool: "hms.harvard.edu",
  stanforduniversity: "stanford.edu", yaleuniversity: "yale.edu", columbiauniversity: "columbia.edu",
  universityofpennsylvania: "upenn.edu", johnshopkinsuniversity: "jhu.edu", dukeuniversity: "duke.edu",
  universityofmiami: "miami.edu", universityofflorida: "ufl.edu", floridastateuniversity: "fsu.edu",
  universityofcentralflorida: "ucf.edu", universityofsouthflorida: "usf.edu", floridainternationaluniversity: "fiu.edu",
  novasoutheasternuniversity: "nova.edu", emoryuniversity: "emory.edu", vanderbiltuniversity: "vanderbilt.edu",
  universityofmichigan: "umich.edu", northwesternuniversity: "northwestern.edu", cornelluniversity: "cornell.edu",
  bostonuniversity: "bu.edu", georgetownuniversity: "georgetown.edu", universityoftexasataustin: "utexas.edu",
  ohiostateuniversity: "osu.edu", theohiostateuniversity: "osu.edu", pennstateuniversity: "psu.edu",
  universityofwashington: "uw.edu", universityofchicago: "uchicago.edu", tulaneuniversity: "tulane.edu",
};
/** Last-resort domain for a logo when the data has none. */
function guessDomain(name: string | null | undefined, school = false): string | null {
  if (!name) return null;
  const key = name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
  if (!key) return null;
  if (SCHOOL_DOMAINS[key]) return SCHOOL_DOMAINS[key];
  void school;
  return null;
}

function logoUrl(domain: string | null): string | null {
  if (!domain) return null;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}


export function normalizeExperience(candidate: CandidateDrawerProps["candidate"], enriched: EnrichedData | null): ExperienceEntry[] {
  if (enriched?.experience?.length) {
    return enriched.experience.map((entry) => ({
      title: entry.title?.name ?? null,
      company: entry.company?.name ?? null,
      startDate: entry.start_date ?? null,
      endDate: entry.end_date ?? null,
      isCurrent: !entry.end_date || entry.is_primary,
      logoDomain: extractDomain(entry.company?.website, entry.company?.linkedin_url),
      logoUrl: null,
      location: Array.isArray(entry.location_names) && entry.location_names.length > 0 ? entry.location_names[0] : null,
      summary: normalizeProfileText(entry.summary) || null,
      salary: null,
    }));
  }

  if (!candidate?.raw) return [];

  const rawExperience = [
    ...getRawArray<Record<string, unknown>>(candidate.raw.experience_history),
    ...getRawArray<Record<string, unknown>>(candidate.raw.experience),
  ];

  return rawExperience.map((entry) => ({
    title:
      typeof entry.title === "string"
        ? entry.title
        : typeof entry.job_title === "string"
          ? entry.job_title
          : (entry.title as { name?: string } | null)?.name ?? null,
    company:
      typeof entry.company_name === "string"
        ? entry.company_name
        : typeof entry.company === "string"
          ? entry.company
          : typeof entry.job_company_name === "string"
            ? entry.job_company_name
            : (entry.company as { name?: string } | null)?.name ?? null,
    startDate:
      typeof entry.start_date === "string"
        ? entry.start_date
        : typeof entry.job_start_date === "string"
          ? entry.job_start_date
          : null,
    endDate:
      typeof entry.end_date === "string"
        ? entry.end_date
        : typeof entry.job_end_date === "string"
          ? entry.job_end_date
          : null,
    isCurrent: Boolean(entry.is_current ?? entry.is_primary ?? !entry.end_date),
    logoDomain: extractDomain(
      typeof entry.company_website === "string" ? entry.company_website : null,
      typeof entry.company_domain === "string" ? entry.company_domain : null,
      typeof entry.company_url === "string" ? entry.company_url : null,
      typeof entry.company_linkedin_url === "string" ? entry.company_linkedin_url : null,
      (entry.company as { website?: string } | null)?.website ?? null,
    ),
    logoUrl: typeof entry.company_logo_url === "string" && entry.company_logo_url ? entry.company_logo_url : null,
    location: typeof entry.location === "string"
      ? entry.location
      : Array.isArray(entry.location_names) && typeof entry.location_names[0] === "string"
        ? (entry.location_names[0] as string)
        : null,
    summary: normalizeProfileText(entry.summary) || null,
    salary: null,
  }));
}



/** Everything the profile lists under a school: activities, societies, athletics, notes. */
function educationDetails(entry: Record<string, unknown>): string | null {
  const parts: string[] = [];
  for (const key of ["summary", "description", "activities_and_societies", "activities", "societies", "grade", "notes"]) {
    const v = entry[key];
    const t = normalizeProfileText(Array.isArray(v) ? v.filter((x) => typeof x === "string").join(", ") : v);
    if (t.trim() && !parts.includes(t.trim())) parts.push(key.startsWith("activit") || key === "societies" ? `Activities: ${t.trim()}` : key === "grade" ? `Grade: ${t.trim()}` : t.trim());
  }
  return parts.length ? parts.join("\n") : null;
}

export function normalizeEducation(candidate: CandidateDrawerProps["candidate"], enriched: EnrichedData | null): EducationEntry[] {
  if (enriched?.education?.length) {
    return enriched.education.map((entry) => ({
      school: entry.school?.name ?? null,
      degree: entry.degrees?.join(", ") || null,
      major: entry.majors?.join(", ") || null,
      startDate: entry.start_date ?? null,
      endDate: entry.end_date ?? null,
      logoDomain: extractDomain(entry.school?.website, entry.school?.linkedin_url),
      logoUrl: null,
      summary: educationDetails(entry as unknown as Record<string, unknown>),
    }));
  }

  if (!candidate?.raw) return [];

  return getRawArray<Record<string, unknown>>(candidate.raw.education).map((entry) => ({
    school:
      typeof entry.school_name === "string"
        ? entry.school_name
        : typeof entry.school === "string"
          ? entry.school
          : (entry.school as { name?: string } | null)?.name ?? null,
    degree: toStringArray(entry.degrees).join(", ") || null,
    major: toStringArray(entry.majors).join(", ") || null,
    startDate: typeof entry.start_date === "string" ? entry.start_date : null,
    endDate: typeof entry.end_date === "string" ? entry.end_date : null,
    logoDomain: extractDomain(
      typeof entry.school_website === "string" ? entry.school_website : null,
      typeof entry.school_url === "string" ? entry.school_url : null,
      typeof entry.school_linkedin_url === "string" ? entry.school_linkedin_url : null,
      (entry.school as { website?: string } | null)?.website ?? null,
    ),
    logoUrl: typeof entry.school_logo_url === "string" && entry.school_logo_url ? entry.school_logo_url : null,
    summary: educationDetails(entry),
  }));


}

function buildSummaryPrompt(
  candidate: NonNullable<CandidateDrawerProps["candidate"]>,
  enriched: EnrichedData | null,
  experience: ExperienceEntry[],
  education: EducationEntry[],
  skills: string[],
  certifications: string[],
) {
  const currentRole = enriched?.job_title || candidate.title || "Unknown";
  const company = enriched?.job_company_name || candidate.current_employer || "Unknown";
  const location = [enriched?.location_locality, enriched?.location_region].filter(Boolean).join(", ") || candidate.location || "Unknown";
  const yearsExperience = candidate.clinical_experience_years ?? candidate.years_experience ?? enriched?.inferred_years_experience ?? "Not shown";
  const career = experience
    .slice(0, 3)
    .map((entry) => `${entry.title || "Unknown role"} at ${entry.company || "Unknown company"} (${formatDateLabelSmart(entry.startDate) || "start not listed"} to ${formatDateLabelSmart(entry.endDate) || "end not listed"})`)
    .join("; ");
  const educationSummary = education
    .slice(0, 3)
    .map((entry) => `${entry.degree || "Degree"}${entry.major ? ` in ${entry.major}` : ""} from ${entry.school || "Unknown school"}`)
    .join("; ");

  return `Write a 3-4 sentence professional summary for a healthcare recruiting context. Be factual and concise.

Name: ${candidate.full_name}
Current Role: ${currentRole} at ${company}
Location: ${location}
Clinical Work Experience: ${yearsExperience}${typeof yearsExperience === "number" ? " years" : ""}. This includes supervised residency/fellowship and licensed post-degree nursing work. Do not count education itself, research-only roles, or pre-licensure support jobs.
Career: ${career || "Not available"}
Education: ${educationSummary || "Not available"}
Skills: ${skills.join(", ") || "Not available"}
Certifications: ${certifications.join(", ") || "Not available"}
Write as a paragraph. Focus on what makes this person valuable to a healthcare recruiter.`;
}

function ContactCard({
  icon,
  label,
  value,
  href,
  onCopy,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  href?: string;
  onCopy: () => void;
}) {
  return (
    <div className="flex items-center gap-4 rounded-lg bg-contact px-4 py-4">
      <div className="text-contact-foreground">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-ui-text-muted">{label}</p>
        {href ? (
          <a href={href} className="truncate text-[15px] text-contact-foreground hover:underline">
            {value}
          </a>
        ) : (
          <p className="truncate text-[15px] text-ui-text-primary">{value}</p>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={onCopy}
        className="h-8 border-ui-border-medium px-3 text-[13px] text-ui-text-secondary hover:bg-ui-surface-hover"
      >
        <Copy className="h-3.5 w-3.5" />
        Copy
      </Button>
    </div>
  );
}

export function CandidateDrawer({
  open,
  onOpenChange,
  candidate,
  savedContactId = null,
  isSaved = false,
  isSavingCandidate = false,
  onSaveCandidate,
  onAddToCampaign,
  filters,
  onPrev,
  onNext,
  hasPrev = false,
  hasNext = false,
}: CandidateDrawerProps) {
  const { size: drawerSize, toggle: toggleDrawerSize, isWide } = useDrawerSize();
  const [enriched, setEnriched] = useState<EnrichedData | null>(null);
  const rawCompanyDomain = candidate?.raw?.company_domain ?? candidate?.raw?.job_company_website;
  const contactEnrich = useContactEnrich(
    open ? candidate?.linkedin_url : null,
    candidate?.full_name,
    savedContactId,
    !savedContactId && !isSaved && onSaveCandidate ? (c) => onSaveCandidate(c) : undefined,
    {
      company: candidate?.current_employer,
      location: candidate?.location,
      title: candidate?.title,
      companyDomain: normalizeDomain(typeof rawCompanyDomain === "string" ? rawCompanyDomain : null),
    },
  );
  const doctorIntelEntry = useDoctorIntel(candidate?.id);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contactUnlocked, setContactUnlocked] = useState(true);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiSummaryLoading, setAiSummaryLoading] = useState(false);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [noteDraft, setNoteDraft] = useState("");
  const summaryCache = useRef<Map<string, string>>(new Map());

  // Per-user fit + notes for this candidate
  const candidatePersonIds = useMemo(() => (candidate ? [candidate.id] : []), [candidate?.id]);
  const { data: fitMap } = useCandidateFits(candidatePersonIds);
  const setFit = useSetCandidateFit();
  const fitStatus = candidate ? fitMap?.get(candidate.id) ?? "unreviewed" : "unreviewed";

  const { data: notes = [] } = useCandidateNotes(candidate?.id ?? null);
  const addNote = useAddCandidateNote();
  const deleteNote = useDeleteCandidateNote();

  // Highlight terms derived from the parsed query
  const highlightTerms = useMemo(
    () => (filters ? collectHighlightTerms(filters) : []),
    [filters],
  );

  // Match chips for the in-drawer "Why they matched" panel
  const matchChips = useMemo(() => {
    if (!candidate) return [];
    // Chips from the engine's per-criterion results when present (spec 10).
    const results = ((candidate as { criteria_results?: CandidateCriterionResult[] }).criteria_results ?? [])
      .filter((r) => r.status === "met" || r.status === "partial");
    if (results.length > 0) {
      return results.map((r) => ({
        id: `crit-${r.criterion_id}`,
        label: r.status === "partial" ? `Partly: ${r.title ?? r.criterion_id}` : (r.title ?? r.criterion_id),
        reason: r.evidence ? `"${r.evidence}"` : r.status === "partial" ? "Partly fits on the profile." : "Shown on the profile.",
        group: "keyword" as const,
      }));
    }
    if (!filters) return [];
    return buildMatchChips(candidate as never, filters);
  }, [candidate, filters]);

  // J/K keyboard navigation while drawer is open
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "j" && hasNext && onNext) {
        e.preventDefault();
        onNext();
      } else if (e.key === "k" && hasPrev && onPrev) {
        e.preventDefault();
        onPrev();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, hasNext, hasPrev, onNext, onPrev]);

  useEffect(() => {
    if (!open || !candidate) {
      setEnriched(null);
      setError(null);
      setShowAllSkills(false);
      setActiveTab("overview");
      setNoteDraft("");
      return;
    }
    setNoteDraft("");

    const cached = summaryCache.current.get(candidate.id);
    setAiSummary(cached ?? null);

    let cancelled = false;

    const fetchEnriched = async () => {
      // Already-purchased enrichment stored on the saved contact — reuse it
      // instead of paying for the same profile again.
      const stored = (candidate.raw as { enriched?: unknown } | undefined)?.enriched;
      if (hasUsableProfileEnrichment(stored)) {
        setEnriched(stored as EnrichedData);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const params: Record<string, unknown> = { action: "enrich_person" };
        if (candidate.linkedin_url) params.linkedin_url = candidate.linkedin_url;
        else if (candidate.email) params.email = candidate.email;
        else {
          setLoading(false);
          return;
        }

        const { data, error: fnError } = await supabase.functions.invoke("search-people", { body: params });
        if (cancelled) return;
        if (fnError) throw fnError;

        // Guard against error response bodies
        if (data && typeof data === "object" && "error" in data) {
          throw new Error(typeof (data as { error: unknown }).error === "string" ? (data as { error: string }).error : "Enrichment failed");
        }
        const payload = (data as { data?: unknown } | null)?.data;
        if (payload && typeof payload === "object") {
          const profile = payload as EnrichedData & {
            work_email?: string | null;
            personal_emails?: string[] | null;
            mobile_phone?: string | null;
            phone_numbers?: string[] | null;
          };
          setEnriched(profile);

          // Persist onto the saved contact so it is kept forever.
          if (savedContactId && hasUsableProfileEnrichment(profile)) {
            const email = profile.work_email || profile.personal_emails?.[0] || null;
            const phone = profile.mobile_phone || profile.phone_numbers?.[0] || null;
            const patch: Record<string, unknown> = {
              raw_data: { ...(candidate.raw ?? {}), enriched: profile },
            };
            if (email) patch.email = email;
            if (phone) patch.phone = phone;
            void supabase.from("candidates").update(patch).eq("id", savedContactId);
          }
        }
      } catch (fetchError) {
        if (cancelled) return;
        console.error("Enrich error:", fetchError);
        setError("Failed to load enriched profile data.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchEnriched();

    return () => { cancelled = true; };
  }, [open, candidate?.id]);

  const experienceEntries = useMemo(() => normalizeExperience(candidate, enriched), [candidate, enriched]);
  const educationEntries = useMemo(() => normalizeEducation(candidate, enriched), [candidate, enriched]);
  const certifications = useMemo(() => {
    const raw = enriched?.certifications?.length
      ? enriched.certifications
      : (candidate?.raw?.certifications ?? []);
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of raw) {
      const name = renderNamedValue(c);
      if (!name) continue;
      const titled = toTitleCase(name);
      const key = titled.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(titled);
    }
    return out;
  }, [candidate?.raw, enriched?.certifications]);
  const primarySkills = useMemo(() => {
    if (candidate?.clinical_skills?.length) return candidate.clinical_skills;
    const rawClinicalSkills = toStringArray(candidate?.raw?.clinical_skills);
    if (rawClinicalSkills.length) return rawClinicalSkills;
    return (enriched?.skills || candidate?.skills || []).slice(0, 12);
  }, [candidate?.clinical_skills, candidate?.raw, candidate?.skills, enriched?.skills]);
  const allSkills = useMemo(() => {
    const rawSkills = toStringArray(candidate?.raw?.all_skills);
    return enriched?.skills?.length ? enriched.skills : rawSkills.length ? rawSkills : candidate?.skills || [];
  }, [candidate?.raw, candidate?.skills, enriched?.skills]);

  useEffect(() => {
    if (!open || !candidate || loading || aiSummary || summaryCache.current.has(candidate.id)) return;

    const generateSummary = async () => {
      setAiSummaryLoading(true);
      try {
        const prompt = buildSummaryPrompt(candidate, enriched, experienceEntries, educationEntries, primarySkills, certifications);
        const { data, error: fnError } = await supabase.functions.invoke("search-people", {
          body: { action: "ai_summary", prompt },
        });

        if (fnError) throw fnError;

        const summary = typeof data?.summary === "string" ? data.summary : null;
        if (summary) {
          setAiSummary(summary);
          summaryCache.current.set(candidate.id, summary);
          return;
        }

        throw new Error("Summary not available");
      } catch {
        const fallback = `${candidate.full_name} is ${candidate.title ? `a ${candidate.title}` : "a healthcare professional"}${candidate.current_employer ? ` at ${candidate.current_employer}` : ""}${candidate.location ? ` based in ${candidate.location}` : ""}. ${(candidate.clinical_experience_years ?? candidate.years_experience ?? 0) > 0 ? `They bring approximately ${candidate.clinical_experience_years ?? candidate.years_experience} years of clinical work experience, including supervised training.` : ""}`.trim();
        setAiSummary(fallback);
        summaryCache.current.set(candidate.id, fallback);
      } finally {
        setAiSummaryLoading(false);
      }
    };

    void generateSummary();
  }, [open, candidate?.id, loading, aiSummary, enriched, experienceEntries, educationEntries, primarySkills, certifications]);

  // Pull current role to feature at top of overview (must be before early return)
  const currentRoleEntry = useMemo(
    () => experienceEntries.find((e) => e.isCurrent) ?? experienceEntries[0] ?? null,
    [experienceEntries],
  );

  // ---------- Juicebox-style derived insights ----------
  const achievements = useMemo(
    () => deriveAchievements(experienceEntries, educationEntries),
    [experienceEntries, educationEntries],
  );

  const companyGroups = useMemo(
    () => groupExperienceByCompany(experienceEntries),
    [experienceEntries],
  );

  const topEducation = useMemo(() => educationEntries[0] ?? null, [educationEntries]);

  const languages = useMemo<string[]>(() => {
    const raw = (enriched as { languages?: unknown } | null)?.languages
      ?? (candidate?.raw?.languages as unknown);
    if (!Array.isArray(raw)) return [];
    return raw
      .map((l) => (typeof l === "string" ? l : renderNamedValue(l)))
      .filter((v): v is string => !!v);
  }, [enriched, candidate?.raw]);

  const aboutText = useMemo<string | null>(() => {
    const s = enriched?.summary
      || candidate?.summary
      || (candidate?.raw?.summary as string | undefined);
    return normalizeProfileText(s) || null;
  }, [enriched?.summary, candidate?.summary, candidate?.raw]);

  function tenureMonths(start: string | null, end: string | null): number {
    if (!start) return 0;
    const s = new Date(start);
    const en = end ? new Date(end) : new Date();
    if (Number.isNaN(s.getTime()) || Number.isNaN(en.getTime()) || en < s) return 0;
    return (en.getFullYear() - s.getFullYear()) * 12 + (en.getMonth() - s.getMonth());
  }

  const currentTenureMonths = useMemo(() => {
    const cur = experienceEntries.find((e) => e.isCurrent);
    return cur ? tenureMonths(cur.startDate, cur.endDate) : 0;
  }, [experienceEntries]);
  const avgTenureMonths = useMemo(() => {
    const tenures = experienceEntries.map((e) => tenureMonths(e.startDate, e.endDate)).filter((m) => m > 0);
    if (!tenures.length) return 0;
    return tenures.reduce((a, b) => a + b, 0) / tenures.length;
  }, [experienceEntries]);

  if (!candidate) return null;

  const yearsExperience = candidate.clinical_experience_years ?? candidate.years_experience ?? enriched?.inferred_years_experience;
  const linkedinUrl = normalizeLinkedInUrl(enriched?.linkedin_url || candidate.linkedin_url);
  const companyName = enriched?.job_company_name || candidate.current_employer;
  const title = enriched?.job_title || candidate.title;
  const locationLabel = [enriched?.location_locality, enriched?.location_region].filter(Boolean).join(", ") || candidate.location;
  const cd = contactEnrich.state.contact;
  const contactEmail = cd.work_email || cd.personal_emails?.[0] || candidate.email || null;
  const contactPhone = cd.phone_numbers?.[0] || candidate.phone || null;
  const _unusedEmail = enriched?.work_email || enriched?.personal_emails?.[0] || candidate.email || null;
  void _unusedEmail;
  const allEmails: { address: string; label: string }[] = (() => {
    const out: { address: string; label: string }[] = [];
    const seen = new Set<string>();
    const push = (addr: string | null | undefined, label: string) => {
      if (!addr) return;
      const key = addr.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ address: addr, label });
    };
    push(cd.work_email, "Work");
    (cd.personal_emails || []).forEach(e => push(e, "Personal"));
    const candEmails = (candidate as unknown as { emails?: string[] }).emails;
    if (Array.isArray(candEmails)) candEmails.forEach(e => push(e, "Other"));
    push(candidate.email, "Other");
    return out;
  })();
  const allPhones: { number: string; label: string }[] = (() => {
    const out: { number: string; label: string }[] = [];
    const seen = new Set<string>();
    const push = (ph: string | null | undefined, label: string) => {
      if (!ph) return;
      const key = ph.replace(/\D/g, "");
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push({ number: ph, label });
    };
    (cd.phone_numbers || []).forEach(p => push(p, "Phone"));
    push(candidate.phone, "Phone");
    return out;
  })();
  const topCompanyDomain = companyGroups[0]?.logoDomain ?? null;
  const topCompanyLogo = companyGroups[0]?.logoUrl ??
    (typeof candidate.raw?.job_company_logo_url === "string" ? (candidate.raw.job_company_logo_url as string) : null);
  const topSchoolDomain = topEducation?.logoDomain ?? null;
  const topSchoolLogo = topEducation?.logoUrl ?? null;
  const headshot = contactEnrich.state.contact.profile_pic_url || enriched?.profile_pic_url || candidate.profile_pic_url ||
    (typeof candidate.raw?.profile_picture_url === "string" ? (candidate.raw.profile_picture_url as string) : null);
  const inferredSalary = enriched?.inferred_salary || candidate.inferred_salary || null;


  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error(`Failed to copy ${label.toLowerCase()}`);
    }
  };

  const handleSave = async () => {
    if (!onSaveCandidate || isSaved) return;
    await onSaveCandidate();
  };

  const handleAddCampaign = () => {
    if (onAddToCampaign) {
      onAddToCampaign();
      return;
    }
    toast.info("Open Campaigns to add this candidate after saving them to the project.");
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={cn(
          "shadow-panel w-full max-w-full gap-0 border-ui-border-medium p-0 transition-[width,max-width] duration-200 ease-out motion-reduce:transition-none",
          isWide
            ? "sm:w-[min(960px,90vw)] sm:max-w-[min(960px,90vw)]"
            : "sm:w-[620px] sm:max-w-[620px]",
        )}
      >
        <TooltipProvider delayDuration={150}>
        <div className="flex h-full flex-col bg-card">
          {/* Row 1: Nav strip — prev/next, J/K hint, expand toggle */}
          <div className="flex h-9 shrink-0 items-center justify-between border-b border-ui-border-light bg-ui-surface-subtle/40 px-3 text-[12px] text-ui-text-muted">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onPrev}
                disabled={!hasPrev}
                className="h-7 gap-1 px-2 text-[12px]"
                aria-label="Previous candidate (K)"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onNext}
                disabled={!hasNext}
                className="h-7 gap-1 px-2 text-[12px]"
                aria-label="Next candidate (J)"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex items-center gap-2 pr-10">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={toggleDrawerSize}
                    className="hidden h-7 w-7 px-0 sm:inline-flex"
                    aria-label={isWide ? "Collapse drawer" : "Expand drawer"}
                  >
                    {isWide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs">
                  {isWide ? "Collapse drawer" : "Expand drawer"}
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          {/* Row 2: Identity — Juicebox-style: name, location, company + school chips */}
          <div className="shrink-0 border-b border-ui-border-light px-5 py-4 pr-12 sm:px-6">
            <div className="flex items-start gap-3">
              <PersonAvatar
                name={toTitleCase(cleanDisplayName(candidate.full_name))}
                src={headshot}
                className="mt-0.5 h-14 w-14"
                textClassName="text-base"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <SheetTitle className="truncate text-[20px] font-bold leading-tight text-ui-text-primary">
                  {toTitleCase(cleanDisplayName(candidate.full_name))}
                </SheetTitle>
                {locationLabel && (
                  <p className="truncate text-[13px] text-ui-text-tertiary">{locationLabel}</p>
                )}
                {(companyName || topEducation?.school) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5">
                    {companyName && (
                      <div className="inline-flex items-center gap-1.5 text-[13px] text-ui-text-secondary">
                        {topCompanyLogo || topCompanyDomain ? (
                          <OrgLogo
                            name={companyName}
                            src={topCompanyLogo}
                            fallbackSrc={logoUrl(topCompanyDomain)}
                            className="h-4 w-4 rounded-sm border-0"
                            textClassName="text-[8px]"
                          />
                        ) : (
                          <Building2 className="h-4 w-4 shrink-0 text-ui-text-muted" />
                        )}
                        <span className="truncate font-medium">{toTitleCase(companyName)}</span>
                      </div>
                    )}
                    {topEducation?.school && (
                      <div className="inline-flex items-center gap-1.5 text-[13px] text-ui-text-secondary">
                        {topSchoolLogo || topSchoolDomain ? (
                          <OrgLogo
                            name={topEducation.school}
                            src={topSchoolLogo}
                            fallbackSrc={logoUrl(topSchoolDomain)}
                            className="h-4 w-4 rounded-sm border-0"
                            textClassName="text-[8px]"
                          />
                        ) : (
                          <GraduationCap className="h-4 w-4 shrink-0 text-ui-text-muted" />
                        )}
                        <span className="truncate">{toTitleCase(topEducation.school)}</span>
                      </div>
                    )}
                  </div>
                )}
                {title && !companyName && (
                  <p className="truncate text-[13px] text-ui-text-secondary">{toTitleCase(title)}</p>
                )}
              </div>

              {linkedinUrl && (
                <a
                  href={linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-linkedin text-linkedin-foreground hover:opacity-90"
                  aria-label="View on LinkedIn"
                >
                  <LinkedInMark className="h-4 w-4" />
                </a>
              )}
            </div>
          </div>


          {/* Row 3: Match chip strip — single line with tooltips */}
          {matchChips.length > 0 && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 max-h-[84px] overflow-y-auto border-b border-ui-border-light bg-primary/15 px-5 py-1.5 sm:px-6">
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-primary-foreground/80">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Matched
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {matchChips.map((chip) => (
                  <Tooltip key={chip.id}>
                    <TooltipTrigger asChild>
                      <span
                        className="inline-flex items-center rounded-full border border-primary/50 bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground"
                        tabIndex={0}
                      >
                        {chip.label}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-xs text-xs">
                      {chip.reason}
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </div>
          )}

          <Tabs value={activeTab} onValueChange={setActiveTab} className="flex min-h-0 flex-1 flex-col">
            {/* Sticky tabs */}
            <div className="sticky top-0 z-10 shrink-0 border-b border-ui-border-light bg-card px-5 sm:px-6">
              <TabsList className="h-auto w-full flex-wrap justify-start gap-1 rounded-none bg-transparent p-0 text-left">
                {([
                  { value: "overview", label: "Overview" },
                  { value: "experience", label: "Experience" },
                  { value: "education", label: "Education" },
                  { value: "skills", label: "Skills" },
                  { value: "notes", label: `Notes${notes.length > 0 ? ` (${notes.length})` : ""}` },
                  ...(isDoctor(candidate) || enriched?.research_profile ? [{ value: "research", label: "Research & Industry" }] : []),
                  { value: "contact", label: "Contact", accent: true },
                ] as { value: string; label: string; accent?: boolean }[]).map((t) => (
                  <TabsTrigger
                    key={t.value}
                    value={t.value}
                    className={cn(
                      "rounded-none border-b-2 border-transparent px-3 py-2.5 text-[13px] font-normal text-ui-text-tertiary data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:shadow-none",
                      t.accent
                        ? "font-semibold text-mint-ink data-[state=active]:border-mint data-[state=active]:text-mint-ink"
                        : "data-[state=active]:border-ui-info data-[state=active]:text-ui-info",
                    )}
                  >
                    {t.label}
                  </TabsTrigger>
                ))}
              </TabsList>

            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {/* OVERVIEW — Juicebox-style: Status row → AI summary → Achievements → About → Stats → Current role */}
              <TabsContent value="overview" className="mt-0 space-y-5 px-5 py-5 pb-24 sm:px-6">
                {/* Inline meta strip — Status · Contact · Notes · Fit */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-ui-text-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-ui-info" />
                    Not contacted
                  </span>

                  <span className="text-ui-text-muted/50">·</span>

                  {!contactEmail && !contactPhone ? (
                    <button type="button" onClick={() => setActiveTab("contact")} className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-[12px] font-semibold text-mint-foreground shadow-sm transition-colors duration-150 hover:bg-mint-ink">
                      <Search className="h-3 w-3" />
                      Find contact info
                    </button>
                  ) : contactUnlocked ? (
                    <span className="inline-flex items-center gap-2 truncate">
                      {contactEmail && (
                        <a
                          href={`mailto:${contactEmail}`}
                          className="max-w-[220px] truncate text-ui-info hover:underline"
                        >
                          {contactEmail}
                        </a>
                      )}
                      {contactPhone && (
                        <a href={`tel:${contactPhone}`} className="text-ui-info hover:underline">
                          {contactPhone}
                        </a>
                      )}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-ui-text-muted">
                        <Lock className="h-3 w-3" />
                        {contactEmail && contactPhone
                          ? "Email & phone hidden"
                          : contactEmail
                            ? "Email hidden"
                            : "Phone hidden"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setContactUnlocked(true)}
                        className="font-medium text-primary hover:underline"
                      >
                        Unlock
                      </button>
                    </span>
                  )}

                  <span className="text-ui-text-muted/50">·</span>

                  <span>
                    {notes.length} note{notes.length === 1 ? "" : "s"}
                  </span>

                  <span className="text-ui-text-muted/50">·</span>

                  <span className="inline-flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <span className="text-ui-text-muted">Fit</span>
                    <FitPill
                      status={fitStatus}
                      onChange={(next) => setFit.mutate({ personId: candidate.id, status: next })}
                      size="sm"
                      stopPropagation={false}
                    />
                  </span>
                </div>


                {/* AI Summary */}
                <div className="rounded-[10px] border border-ai-border bg-ai px-4 py-4">
                  <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ai-foreground">
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Summary
                  </div>
                  {aiSummaryLoading || loading ? (
                    <div className="space-y-2">
                      <div className="h-3.5 w-full animate-pulse rounded bg-ui-border-light" />
                      <div className="h-3.5 w-5/6 animate-pulse rounded bg-ui-border-light" />
                      <div className="h-3.5 w-3/4 animate-pulse rounded bg-ui-border-light" />
                    </div>
                  ) : (
                    <p className="whitespace-pre-line break-words text-[14px] leading-6 text-ui-text-secondary">
                      {aiSummary ? highlightText(normalizeProfileText(aiSummary), highlightTerms) : "Summary not available."}
                    </p>
                  )}
                </div>

                {/* Achievement badges — auto-derived signal pills */}
                {achievements.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ui-text-muted">
                      <TrendingUp className="h-3 w-3" />
                      Signals
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {achievements.map((a) => (
                        <Tooltip key={a.id}>
                          <TooltipTrigger asChild>
                            <span
                              tabIndex={0}
                              className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[12px] font-medium text-ui-text-primary"
                            >
                              {a.label}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="bottom" className="max-w-xs text-xs">
                            {a.reason}
                          </TooltipContent>
                        </Tooltip>
                      ))}
                    </div>
                  </section>
                )}

                {/* About — provider summary */}
                {aboutText && (
                  <section className="space-y-2">
                    <SectionHeading label="About" />
                    <p className="whitespace-pre-line text-[14px] leading-6 text-ui-text-secondary line-clamp-5">
                      {aboutText}
                    </p>
                  </section>
                )}

                {/* Tenure is role-specific; clinical experience includes supervised training. */}
                {(avgTenureMonths > 0 || currentTenureMonths > 0 || typeof yearsExperience === "number") && (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-[10px] border border-ui-border-light bg-ui-surface-subtle/40 px-3 py-2.5">
                      <p className="text-[11px] uppercase tracking-wide text-ui-text-muted">Avg tenure</p>
                      <p className="mt-0.5 text-[14px] font-semibold text-ui-text-primary">
                        {avgTenureMonths > 0 ? formatMonths(Math.round(avgTenureMonths)) : "-"}
                      </p>
                    </div>
                    <div className="rounded-[10px] border border-ui-border-light bg-ui-surface-subtle/40 px-3 py-2.5">
                      <p className="text-[11px] uppercase tracking-wide text-ui-text-muted">Current tenure</p>
                      <p className="mt-0.5 text-[14px] font-semibold text-ui-text-primary">
                        {currentTenureMonths > 0 ? formatMonths(currentTenureMonths) : "-"}
                      </p>
                    </div>
                    <div className="rounded-[10px] border border-ui-border-light bg-ui-surface-subtle/40 px-3 py-2.5">
                      <p className="text-[11px] uppercase tracking-wide text-ui-text-muted">Clinical exp.</p>
                      <p className="mt-0.5 text-[14px] font-semibold text-ui-text-primary" title={candidate.experience_evidence ?? "Dated clinical work, including supervised training"}>
                        {typeof yearsExperience === "number" ? `${yearsExperience} yrs` : "Not shown"}
                      </p>
                    </div>
                  </div>
                )}

                {/* Current Role — featured card */}
                {currentRoleEntry && (
                  <section className="rounded-[10px] border border-primary/25 bg-primary/[0.04] px-4 py-3">
                    <div className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-primary">
                      <span className="inline-block h-2 w-2 rounded-full bg-timeline-current ring-2 ring-timeline-ring" />
                      Current Role
                    </div>
                    <p className="text-[15px] font-semibold text-ui-text-primary">
                      {currentRoleEntry.title ? toTitleCase(currentRoleEntry.title) : "Unknown role"}
                    </p>
                    <p className="text-[14px] text-ui-text-secondary">
                      {currentRoleEntry.company ? toTitleCase(currentRoleEntry.company) : "Unknown company"}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ui-text-muted">
                      {formatRoleRange(currentRoleEntry.startDate, currentRoleEntry.endDate, currentRoleEntry.isCurrent)}
                      {(() => {
                        const dur = formatExperienceDuration(currentRoleEntry.startDate, currentRoleEntry.endDate);
                        return dur ? ` · ${dur}` : "";
                      })()}
                    </p>
                  </section>
                )}

                <CompanyIntelCard
                  companyName={companyName}
                  domain={topCompanyDomain}
                  companyId={typeof candidate.raw?.job_company_id === "number" ? (candidate.raw.job_company_id as number) : null}
                />

                {error && <p className="text-[13px] text-ui-text-muted">{error}</p>}
              </TabsContent>

              {/* EXPERIENCE — grouped by company with sub-role timeline */}
              <TabsContent value="experience" className="mt-0 space-y-6 px-5 py-5 pb-24 sm:px-6">
                {companyGroups.length > 0 ? (
                  <div className="space-y-6">
                    {companyGroups.map((group, gi) => {
                      const companyName = group.company ? toTitleCase(group.company) : "Unknown company";
                      const companyInitials = getInitials(group.company || "?");
                      const totalLabel = group.totalMonths > 0 ? formatMonths(group.totalMonths) : null;
                      return (
                        <section key={`${group.company}-${gi}`} className="space-y-3">
                          {/* Company header */}
                          <div className="flex items-center gap-3">
                            <OrgLogo
                              name={group.company || companyInitials}
                              src={group.logoUrl}
                              fallbackSrc={logoUrl(group.logoDomain ?? resolveCompanyDomain(group.company) ?? guessDomain(group.company))}
                              className="h-10 w-10"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[15px] font-semibold text-ui-text-primary">{companyName}</p>
                              {totalLabel && (
                                <p className="text-[12px] text-ui-text-muted">{totalLabel}</p>
                              )}
                            </div>
                          </div>

                          {/* Sub-role timeline */}
                          <ol className="relative ml-[18px] space-y-4 border-l border-ui-border-light pl-4">
                            {group.roles.map((role, ri) => {
                              const duration = formatExperienceDuration(role.startDate, role.endDate);
                              const promotion = ri < group.roles.length - 1 && isPromotion(role, group.roles[ri + 1]);
                              const salary = role.salary || (ri === 0 ? formatSalary(inferredSalary) : null);
                              return (
                                <li key={`${role.title}-${ri}`} className="relative">
                                  <span
                                    className={cn(
                                      "absolute -left-[22px] top-1.5 h-2 w-2 rounded-full",
                                      role.isCurrent ? "bg-timeline-current ring-2 ring-timeline-ring" : "bg-ui-border-medium",
                                    )}
                                    aria-hidden="true"
                                  />
                                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-baseline gap-x-2">
                                        <p className="text-[14px] font-semibold text-ui-text-primary">
                                          {role.title ? toTitleCase(role.title) : "Unknown role"}
                                        </p>
                                        {promotion && (
                                          <span className="rounded-[4px] bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                                            Promotion
                                          </span>
                                        )}
                                        {role.isCurrent && !promotion && (
                                          <span className="rounded-[4px] bg-current-badge px-1.5 py-0 text-[10px] font-semibold text-current-badge-foreground">
                                            Current
                                          </span>
                                        )}
                                      </div>
                                      {role.location && (
                                        <p className="text-[12px] text-ui-text-tertiary">{role.location}</p>
                                      )}
                                    </div>
                                    <p className="shrink-0 text-[12px] text-ui-text-muted">
                                      {formatRoleRange(role.startDate, role.endDate, role.isCurrent)}
                                      {duration ? ` · ${duration}` : ""}
                                    </p>
                                  </div>
                                  {salary && (
                                    <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                                      {salary}
                                    </div>
                                  )}
                                  {role.summary && (
                                    <p className="mt-1.5 whitespace-pre-line text-[13px] leading-5 text-ui-text-secondary">
                                      {role.summary}
                                    </p>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        </section>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[14px] text-ui-text-tertiary">No experience history available.</p>
                )}
              </TabsContent>

              {/* EDUCATION — dedicated tab */}
              <TabsContent value="education" className="mt-0 space-y-4 px-5 py-5 pb-24 sm:px-6">
                {educationEntries.length > 0 ? (
                  educationEntries.map((entry, index) => {
                    const degreeInfo = formatDegree(
                      entry.degree && entry.major
                        ? { degree: entry.degree, major: entry.major }
                        : entry.degree ?? entry.major,
                    );
                    const school = entry.school ? toTitleCase(entry.school) : "Unknown school";
                    const schoolInitials = getInitials(entry.school || "?");
                    const startYear = formatDateLabelSmart(entry.startDate);
                    const endYear = formatDateLabelSmart(entry.endDate);
                    const dateLabel = startYear || endYear ? `${startYear || "Start not listed"} to ${endYear || "End not listed"}` : "Dates not listed";
                    return (
                      <div
                        key={`${entry.school}-${index}`}
                        className="flex gap-3 rounded-[10px] border border-ui-border-light bg-ui-surface-subtle/30 px-4 py-3"
                      >
                        <OrgLogo
                          name={entry.school || schoolInitials}
                          src={entry.logoUrl}
                          fallbackSrc={logoUrl(entry.logoDomain ?? resolveCompanyDomain(entry.school) ?? guessDomain(entry.school, true))}
                          className="h-10 w-10"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[14px] font-semibold text-ui-text-primary">{school}</p>
                          {degreeInfo.display && (
                            <p className="text-[13px] text-ui-text-secondary">{degreeInfo.display}</p>
                          )}
                          {dateLabel && (
                            <p className="mt-0.5 text-[12px] text-ui-text-muted">{dateLabel}</p>
                          )}
                          {entry.summary && (
                            <p className="mt-1.5 whitespace-pre-line text-[13px] leading-5 text-ui-text-secondary">
                              {entry.summary}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-[14px] text-ui-text-tertiary">No education on file.</p>
                )}
              </TabsContent>

              {/* SKILLS — dedicated tab with certs, clinical, additional, languages */}
              <TabsContent value="skills" className="mt-0 space-y-6 px-5 py-5 pb-24 sm:px-6">
                {certifications.length > 0 && (
                  <section className="space-y-2">
                    <SectionHeading label="Certifications" />
                    <div className="flex flex-wrap gap-1.5">
                      {certifications.map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center rounded-md border border-ui-border-light bg-ui-surface-subtle px-2 py-0.5 text-[12px] text-ui-text-secondary"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </section>
                )}

                {primarySkills.length > 0 && (
                  <section className="space-y-2">
                    <SectionHeading label="Clinical Skills" />
                    <div className="flex flex-wrap gap-1.5">
                      {primarySkills.map((s) => (
                        <span key={s} className="rounded-md bg-tag px-2 py-0.5 text-[12px] text-tag-foreground">
                          {s}
                        </span>
                      ))}
                    </div>
                  </section>
                )}

                {allSkills.length > primarySkills.length && (
                  <section className="space-y-2">
                    <SectionHeading label="Skill Map" />
                    <div className="flex flex-wrap gap-1.5">
                      {(showAllSkills ? allSkills : allSkills.slice(0, Math.max(primarySkills.length, 10))).map((s) => (
                        <span
                          key={s}
                          className="inline-flex items-center rounded-md border border-ui-border-light bg-card px-2 py-0.5 text-[12px] text-ui-text-secondary"
                        >
                          {s}
                        </span>
                      ))}
                      {!showAllSkills && allSkills.length > Math.max(primarySkills.length, 10) && (
                        <button
                          type="button"
                          onClick={() => setShowAllSkills(true)}
                          className="rounded-md px-2 py-0.5 text-[12px] font-medium text-ui-info hover:underline"
                        >
                          +{allSkills.length - Math.max(primarySkills.length, 10)}
                        </button>
                      )}
                      {showAllSkills && (
                        <button
                          type="button"
                          onClick={() => setShowAllSkills(false)}
                          className="rounded-md px-2 py-0.5 text-[12px] font-medium text-ui-info hover:underline"
                        >
                          Show less
                        </button>
                      )}
                    </div>
                  </section>
                )}

                {languages.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center gap-2">
                      <SectionHeading label="Languages" />
                      <MessageCircle className="h-3.5 w-3.5 text-ui-text-muted" aria-hidden="true" />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {languages.map((l) => (
                        <span
                          key={l}
                          className="inline-flex items-center gap-1 rounded-md border border-ui-border-light bg-card px-2 py-0.5 text-[12px] text-ui-text-secondary"
                        >
                          <LanguagesIcon className="h-3 w-3" aria-hidden="true" />
                          {toTitleCase(l)}
                        </span>
                      ))}
                    </div>
                  </section>
                )}

                {certifications.length === 0
                  && primarySkills.length === 0
                  && allSkills.length === 0
                  && languages.length === 0 && (
                  <p className="text-[14px] text-ui-text-tertiary">No skills on file.</p>
                )}
              </TabsContent>


              <TabsContent value="notes" className="mt-0 space-y-5 px-6 py-6 pb-28 sm:px-7">
                <div className="flex items-center gap-2 text-[12px] text-ui-text-muted">
                  <StickyNote className="h-3.5 w-3.5" />
                  Private, only you can see these notes.
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!candidate || !noteDraft.trim()) return;
                    addNote.mutate(
                      { personId: candidate.id, body: noteDraft },
                      {
                        onSuccess: () => {
                          setNoteDraft("");
                          toast.success("Note saved");
                        },
                        onError: (err) => {
                          toast.error(err instanceof Error ? err.message : "Failed to save note");
                        },
                      },
                    );
                  }}
                  className="space-y-2"
                >
                  <Textarea
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="e.g. Reached out 4/16, waiting on reply…"
                    rows={3}
                    className="resize-none border-ui-border-medium bg-card text-[14px]"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] text-ui-text-muted">
                      ⌘/Ctrl + Enter to save
                    </span>
                    <Button
                      type="submit"
                      disabled={!noteDraft.trim() || addNote.isPending}
                      className="h-9 bg-ui-info px-4 text-[13px] font-medium text-ui-info-foreground hover:bg-ui-info/90"
                    >
                      {addNote.isPending ? "Saving…" : "Add note"}
                    </Button>
                  </div>
                </form>

                {notes.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-ui-border-light px-4 py-6 text-center text-[13px] text-ui-text-muted">
                    No notes yet. Capture context, follow-ups, or anything you'd want to remember next time you see this profile.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {notes.map((note) => (
                      <div
                        key={note.id}
                        className="group rounded-lg border border-ui-border-light bg-ui-surface-subtle/40 px-4 py-3"
                      >
                        <p className="whitespace-pre-wrap text-[14px] leading-6 text-ui-text-primary">
                          {note.body}
                        </p>
                        <div className="mt-2 flex items-center justify-between text-[11px] text-ui-text-muted">
                          <span>{new Date(note.created_at).toLocaleString()}</span>
                          <button
                            type="button"
                            onClick={() => {
                              if (!candidate) return;
                              deleteNote.mutate(
                                { id: note.id, personId: candidate.id },
                                {
                                  onSuccess: () => toast.success("Note deleted"),
                                  onError: (err) =>
                                    toast.error(err instanceof Error ? err.message : "Failed to delete note"),
                                },
                              );
                            }}
                            className="inline-flex items-center gap-1 opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
                            aria-label="Delete note"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              {(isDoctor(candidate) || enriched?.research_profile) && (
                <TabsContent value="research" className="mt-0 space-y-6 px-5 py-5 pb-24 sm:px-6">
                  {enriched?.research_profile && <ResearchProfileCard profile={enriched.research_profile} />}
                  {isDoctor(candidate) && <DoctorIntelTab person={candidate} />}
                </TabsContent>
              )}

              <TabsContent value="contact" className="mt-0 px-6 py-6 pb-28 sm:px-7">
                <ContactEnrichPanel
                  key={candidate.id}
                  state={contactEnrich.state}
                  busy={contactEnrich.busy}
                  onEnrich={contactEnrich.run}
                  onCopy={(v, l) => void handleCopy(v, l)}
                  fallbackEmail={allEmails.find((e) => e.label === "Other")?.address ?? null}
                  fallbackPhone={cd.phone_numbers?.length ? null : allPhones[0]?.number ?? null}
                  candidateName={candidate.full_name}
                />
              </TabsContent>
            </div>
          </Tabs>

          <div className="shrink-0 border-t border-ui-border-light bg-card px-6 py-4 sm:px-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button
                type="button"
                variant="outline"
                onClick={handleSave}
                disabled={!onSaveCandidate || isSaved || isSavingCandidate}
                className="h-12 flex-1 border-ui-border-medium bg-card text-[14px] font-medium text-ui-text-secondary hover:bg-ui-surface-hover"
              >
                {isSaved ? "Saved to Project" : isSavingCandidate ? "Saving…" : "Save to Project"}
              </Button>
              {candidate && (
                <ExportMenu
                  getCandidates={() => [{
                    ...candidate,
                    work_email: cd.work_email ?? null,
                    personal_email: cd.personal_emails?.[0] ?? null,
                    phone: cd.phone_numbers?.[0] ?? candidate.phone,
                    raw: {
                      ...(candidate.raw ?? {}),
                      ...(enriched ? { enriched } : {}),
                      ...(doctorIntelEntry?.status === "ready" && doctorIntelEntry.data ? { doctor_intel: doctorIntelEntry.data } : {}),
                    },
                  } as unknown as AnyCandidate]}
                  size="default"
                  className="h-12 sm:w-auto"
                  scopeLabel="Individual profile"
                />
              )}
            </div>
          </div>
        </div>
        </TooltipProvider>
      </SheetContent>
    </Sheet>
  );
}
