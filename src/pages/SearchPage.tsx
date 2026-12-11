import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { prefetchDoctorIntel } from "@/lib/doctorIntel";
import { AppLayout } from "@/components/AppLayout";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { CandidateDrawer } from "@/components/CandidateDrawer";
import { SearchHero } from "@/components/search/SearchHero";
import type { ParsedFilters } from "@/components/search/FilterReview";
import { FilterEditor } from "@/components/search/FilterEditor";
import { SearchResults, type Candidate, type CandidateCriterionResult } from "@/components/search/SearchResults";
import { QueryReadback, type FilterField } from "@/components/search/QueryReadback";
import { CriteriaPanel, newCriterionId } from "@/components/search/CriteriaPanel";
import { ReviewMode } from "@/components/search/ReviewMode";
import { SearchAnalytics, type AnalyticsFilter } from "@/components/search/SearchAnalytics";
import { buildSearchAnalytics, stateOf, placeOf } from "@/lib/buildSearchAnalytics";
import type { CriterionCheck } from "@/components/search/ResultsTable";
import type { ResultsView } from "@/components/search/SearchResults";
import type { TableSort } from "@/components/search/ResultsTable";
import { mergeRanking, recomputeRanking, shortTitle, sortByCriterion, type RankingCriterion, type RequiredCriterion } from "@/lib/ranking";
import { cn } from "@/lib/utils";
import { AgentReasoningPanel } from "@/components/search/AgentReasoningPanel";
import { SearchNetworkLoader } from "@/components/search/SearchNetworkLoader";
import type { ActiveFilter } from "@/components/search/ActiveFilterBar";
import { buildReasoningLines, classifyFilters } from "@/components/search/reasoning-script";
import { dropSpecialtyEchoes, locationLabelsFromParsed } from "@/components/search/filter-utils";
import { useSearchHistory } from "@/hooks/useSearchHistory";
import { projectNameFromQuery } from "@/hooks/useProjectStats";
import { useProject, useProjects, useAddCandidates, useProjectCandidates, useCreateProject } from "@/hooks/useProjects";
import { invokeSearchPeople, fetchSearchUsage, pingEngagement, SearchLimitError, type SearchUsage } from "@/lib/search-meter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SaveToProjectDialog } from "@/components/SaveToProjectDialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, RotateCcw } from "lucide-react";
import { BroadSearchPanel } from "@/components/search/BroadSearchPanel";
import { SEARCH_RESET_EVENT } from "@/lib/search-reset";

const NO_PROJECT = "__none__";
const NEW_PROJECT = "__new__";

type SearchStep = "hero" | "results";

const VIEW_KEY = "oslr.results.view";
function readView(): ResultsView {
  try { return window.localStorage.getItem(VIEW_KEY) === "list" ? "list" : "table"; } catch { return "table"; }
}

/** Healthcare suggestions for the Criteria panel, keyed off the parse. */
function suggestionsFor(roleClass: string | null | undefined, specialties: string[]): string[] {
  const rc = (roleClass ?? "").toLowerCase();
  if (/nurse|rn|np|crna/.test(rc)) {
    return ["BSN or higher", "Charge nurse experience", "Magnet hospital experience", "3+ years in the current specialty", "Travel or per diem experience"];
  }
  const base = ["Fellowship trained", "Board certified", "5+ years in practice", "Private practice", "Academic medical center experience", "Leadership role such as chief or director"];
  if (specialties.some((x) => /ortho|joint|arthro/i.test(x))) {
    return ["Revision arthroplasty", "Outpatient or ASC total joints", "Direct anterior hip approach", "Accepting call at a Level II trauma center", ...base];
  }
  return base;
}

/**
 * The engine build this UI was written against. Lovable rebuilds the UI on
 * every push but redeploys an edge function only when asked, so the two can
 * drift (2026-10-13: a v4 UI ran a v3 engine and every number on the page
 * was wrong). When the response names a different build, say so.
 */

const EMPTY_FILTERS: ParsedFilters = {
  job_titles: [],
  locations: [],
  companies: [],
  keywords: [],
  experience_years: null,
  specialties: [],
  role_class: null,
  employment_model: null,
};

export default function SearchPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const autoRanRef = useRef(false);
  const activeRequestRef = useRef(0);

  const { data: project } = useProject(projectId ?? "");
  const { data: existingCandidates = [] } = useProjectCandidates(projectId ?? "");
  const { data: allProjects = [] } = useProjects();
  const addCandidates = useAddCandidates();
  const createProject = useCreateProject();
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const handleCreateProject = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      const id = await createProject.mutateAsync({ name });
      setNewOpen(false);
      toast.success(`Project "${name}" created. Saves now go there.`);
      navigate(`/projects/${id}/search`, { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create project");
    }
  };
  const [pendingSave, setPendingSave] = useState<{
    candidates: Candidate[];
    contact?: { email: string | null; phone: string | null };
  } | null>(null);

  const { addEntry } = useSearchHistory(projectId);
  /** Every typed search lives in a project: outside one, create it from the query first. */
  const startSearch = async (q: string) => {
    if (projectId) { runFullSearch(q); return; }
    try {
      const id = await createProject.mutateAsync({ name: projectNameFromQuery(q), description: q });
      navigate(`/projects/${id}/search?q=${encodeURIComponent(q)}`, { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start the search");
    }
  };
  const [step, setStep] = useState<SearchStep>("hero");
  const [heroFocusKey, setHeroFocusKey] = useState(0);
  const [query, setQuery] = useState("");
  const [broadSearch, setBroadSearch] = useState<{ total: number; roleLabel: string } | null>(null);
  const [filters, setFilters] = useState<ParsedFilters>(EMPTY_FILTERS);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  // Pre-load doctors' payments, research and trials in the background as results land.
  useEffect(() => { if (candidates.length) prefetchDoctorIntel(candidates); }, [candidates]);
  const [revealedCount, setRevealedCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [totalIsEstimate, setTotalIsEstimate] = useState(false);
  const [filteredBreakdown, setFilteredBreakdown] = useState<Record<string, number> | null>(null);
  const [browsableTotal, setBrowsableTotal] = useState(0);
  const [hiddenCandidates, setHiddenCandidates] = useState<Candidate[]>([]);
  const [resultsTab, setResultsTab] = useState<"results" | "analytics">("results");
  // Ranked criteria (docs/oslr-criteria-ranking-spec.md 3.3, 6.1, 9).
  const [ranking, setRankingState] = useState<RankingCriterion[]>([]);
  const rankingRef = useRef<RankingCriterion[]>([]);
  const removedRef = useRef<Set<string>>(new Set());
  const setRanking = (next: RankingCriterion[]) => {
    const nextIds = new Set(next.map((c) => c.id));
    for (const c of rankingRef.current) if (!nextIds.has(c.id)) removedRef.current.add(c.id);
    rankingRef.current = next;
    setRankingState(next);
  };
  const [requiredCriteria, setRequiredCriteria] = useState<(RequiredCriterion & { subspecialty?: boolean })[]>([]);
  const [providerTotal, setProviderTotal] = useState<number | null>(null);
  const [analyticsFilter, setAnalyticsFilter] = useState<AnalyticsFilter | null>(null);
  const [cantCheck, setCantCheck] = useState<{ id: string; label: string }[]>([]);
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [filterFocus, setFilterFocus] = useState<FilterField | null>(null);
  const [view, setViewState] = useState<ResultsView>(readView);
  const setView = (v: ResultsView) => {
    setViewState(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* storage blocked */ }
  };
  const [tableSort, setTableSort] = useState<TableSort>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [serverSuggestions, setServerSuggestions] = useState<string[]>([]);
  const [checks, setChecks] = useState<Record<string, CriterionCheck>>({});
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const explainAsked = useRef<Set<string>>(new Set());
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewStartId, setReviewStartId] = useState<string | null>(null);
  const withExplanations = (rows: Candidate[]) => Object.keys(explanations).length === 0 ? rows : rows.map((c) => ({
    ...c,
    criteria_results: c.criteria_results?.map((r) => {
      const e = explanations[`${c.id}|${r.criterion_id}`];
      return e && !r.explanation ? { ...r, explanation: e } : r;
    }),
  }));
  const ranked = useMemo(
    () => recomputeRanking(withExplanations(candidates), withExplanations(hiddenCandidates), ranking),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [candidates, hiddenCandidates, ranking, explanations],
  );

  /** Check added or edited criteria against this run's rows (spec 6.2). No credits. */
  const applyCriteria = async (onlyId?: string) => {
    const todo = rankingRef.current.filter((c) => c.pending && (!onlyId || c.id === onlyId));
    if (todo.length === 0) return;
    if (!runId) {
      setChecks((prev) => ({ ...prev, ...Object.fromEntries(todo.map((c) => [c.id, { state: "error", message: "Run the search again to check this." } as CriterionCheck])) }));
      return;
    }
    const count = candidates.length + hiddenCandidates.length;
    setChecks((prev) => ({ ...prev, ...Object.fromEntries(todo.map((c) => [c.id, { state: "checking", count } as CriterionCheck])) }));
    try {
      const data = await invokeSearchPeople({
        action: "rank_criteria",
        run_id: runId,
        criteria: todo.map(({ pending: _p, ...c }) => c),
      });
      const byRow = (data?.criteria_results_by_row ?? {}) as Record<string, CandidateCriterionResult[]>;
      const titles = (data?.titles ?? {}) as Record<string, string>;
      const failed = new Set<string>(Array.isArray(data?.failed) ? data.failed : []);
      const done = new Set(todo.map((c) => c.id).filter((id) => !failed.has(id)));
      const merge = (rows: Candidate[]) => rows.map((c) => {
        const fresh = (byRow[c.id] ?? []).filter((r) => done.has(r.criterion_id)).map((r) => ({ ...r, group: "preferred" as const }));
        if (fresh.length === 0 && done.size === 0) return c;
        const keep = (c.criteria_results ?? []).filter((r) => !done.has(r.criterion_id));
        const missing = [...done].filter((id) => !fresh.some((r) => r.criterion_id === id)).map((id): CandidateCriterionResult => ({
          criterion_id: id, status: "unknown", source: "grader", evidence: null, section: null, explanation: null, group: "preferred",
        }));
        return { ...c, criteria_results: [...keep, ...fresh, ...missing] };
      });
      setCandidates((prev) => merge(prev));
      setHiddenCandidates((prev) => merge(prev));
      setRanking(rankingRef.current.map((c) => (done.has(c.id) ? { ...c, pending: false, title: titles[c.id] || c.title } : c)));
      setChecks((prev) => {
        const next = { ...prev };
        for (const c of todo) {
          if (failed.has(c.id)) next[c.id] = { state: "error", message: "Could not check this criterion." };
          else delete next[c.id];
        }
        return next;
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not check this criterion.";
      setChecks((prev) => ({ ...prev, ...Object.fromEntries(todo.map((c) => [c.id, { state: "error", message } as CriterionCheck])) }));
    }
  };

  /** Lazy one-sentence explanations (spec 6.4), cached per run, row and criterion. */
  const requestExplanations = (rows: Candidate[]) => {
    if (!runId) return;
    const scoredIds = new Set(rankingRef.current.filter((c) => !c.pending).map((c) => c.id));
    const textOf = new Map(rankingRef.current.map((c) => [c.id, c.text]));
    const items = rows.flatMap((c) => (c.criteria_results ?? [])
      .filter((r) => scoredIds.has(r.criterion_id) && !r.explanation && !explainAsked.current.has(`${c.id}|${r.criterion_id}`))
      .map((r) => ({ row_id: c.id, criterion_id: r.criterion_id, text: textOf.get(r.criterion_id) ?? r.criterion_id, status: r.status, evidence: r.evidence })));
    if (items.length === 0) return;
    items.forEach((it) => explainAsked.current.add(`${it.row_id}|${it.criterion_id}`));
    invokeSearchPeople({ action: "explain_criteria", run_id: runId, items })
      .then((data) => {
        const got = (data?.explanations ?? {}) as Record<string, string>;
        if (Object.keys(got).length) setExplanations((prev) => ({ ...prev, ...got }));
      })
      .catch(() => {
        // Let a later page view ask again; the evidence quote still shows.
        items.forEach((it) => explainAsked.current.delete(`${it.row_id}|${it.criterion_id}`));
      });
  };
  const displayRows = useMemo(() => {
    const base = analyticsFilter?.kind === "criterion"
      ? ranked.kept.filter((c) => (c.criteria_results?.find((r) => r.criterion_id === analyticsFilter.id)?.status ?? "unknown") === analyticsFilter.status)
      : analyticsFilter?.kind === "state"
        ? ranked.kept.filter((c) => stateOf(c) === analyticsFilter.state)
        : analyticsFilter?.kind === "city"
        ? ranked.kept.filter((c) => placeOf(c) === `${analyticsFilter.city}|${analyticsFilter.state}`)
        : analyticsFilter?.kind === "employer"
          ? ranked.kept.filter((c) => (c.current_employer ?? "").trim() === analyticsFilter.employer)
          : ranked.kept;
    if (view !== "table" || !tableSort) return base;
    if (tableSort.key === "criterion") return sortByCriterion(base, tableSort.id);
    return tableSort.dir === "desc" ? base : [...base].reverse();
  }, [ranked, view, tableSort, analyticsFilter]);
  const analytics = useMemo(
    () => buildSearchAnalytics(ranked.kept, ranked.setAside, requiredCriteria, ranking, { providerTotal }),
    [ranked, requiredCriteria, ranking, providerTotal],
  );
  const keptCount = ranked.kept.length;
  const rankingSuggestions = serverSuggestions.length > 0 ? serverSuggestions : suggestionsFor(filters.role_class, filters.specialties);
  const setAsideRows = ranked.setAside;
  const restoreCandidate = (c: Candidate) => {
    if (candidates.some((x) => x.id === c.id)) {
      // Set aside here for a must-have: keep it in results for this session.
      setCandidates((prev) => prev.map((x) => (x.id === c.id ? { ...x, restored: true } : x)));
      return;
    }
    setHiddenCandidates((prev) => prev.filter((x) => x.id !== c.id));
    setCandidates((prev) => [...prev, { ...c, restored: true }]);
    setTotal((t) => t + 1);
    setBrowsableTotal((b) => b + 1);
    setRevealedCount((n) => n + 1);
  };
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drawerCandidate, setDrawerCandidate] = useState<Candidate | null>(null);
  const [filterEditorOpen, setFilterEditorOpen] = useState(false);
  const [parsedPayload, setParsedPayload] = useState<Record<string, unknown> | null>(null);
  const [scrollToken, setScrollToken] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [geoScope, setGeoScope] = useState<Record<string, unknown> | null>(null);
  const [companyScope, setCompanyScope] = useState<Record<string, unknown> | null>(null);
  const [specialtyFunnel, setSpecialtyFunnel] = useState<Record<string, unknown> | null>(null);
  const [searchPhase, setSearchPhase] = useState<"idle" | "running" | "done" | "error">("idle");
  useEffect(() => {
    if (searchPhase === "done") { setDetailsOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); }
  }, [searchPhase]);
  const [usage, setUsage] = useState<SearchUsage | null>(null);
  const burstRetryRef = useRef(0);

  useEffect(() => { fetchSearchUsage().then((u) => u && setUsage(u)); }, []);
  useEffect(() => { if (drawerCandidate) pingEngagement(); }, [drawerCandidate?.id]);

  // Auto-run a search if ?q= is present (e.g. coming from onboarding step 5)
  useEffect(() => {
    const q = searchParams.get("q");
    if (q && !autoRanRef.current) {
      autoRanRef.current = true;
      runFullSearch(q);
      const next = new URLSearchParams(searchParams);
      next.delete("q");
      setSearchParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // A person counts as saved when their provider id OR their LinkedIn URL is
  // already in the project — LinkedIn matching keeps candidates saved under
  // the old data provider recognized by the new one.
  const normLinkedin = (url?: string | null) =>
    (url ?? "").toLowerCase().replace(/\/+$/, "").replace(/^https?:\/\/(www\.)?/, "");
  const savedPersonIds = new Set(existingCandidates.map((c) => c.person_id).filter(Boolean));
  const savedLinkedin = new Set(
    existingCandidates.map((c) => normLinkedin(c.linkedin_url)).filter(Boolean),
  );
  const savedIds = new Set(
    candidates
      .filter((c) =>
        savedPersonIds.has(String(c.id)) ||
        (!!c.linkedin_url && savedLinkedin.has(normLinkedin(c.linkedin_url)))
      )
      .map((c) => c.id),
  );

  /**
   * Single-shot: parse + run search in one go. Navigates to results step
   * immediately so the reasoning panel and skeletons are visible while
   * the request is in flight.
   */
  const runFullSearch = async (q: string, overrideFilters?: ParsedFilters) => {
    const requestId = ++activeRequestRef.current;
    setQuery(q);
    setStep("results");
    setBroadSearch(null);
    setSearchPhase("running");
    setSelected(new Set());
    setCandidates([]);
    setRevealedCount(0);
    setTotal(0);
    setFilteredBreakdown(null);
    setBrowsableTotal(0);
    setHiddenCandidates([]);
    setHasMore(false);
    setPage(1);
    setScrollToken(null);
    setGeoScope(null);
    setTableSort(null);
    removedRef.current = new Set();
    setRanking([]);
    setChecks({});
    setAnalyticsFilter(null);
    setProviderTotal(null);
    setExplanations({});
    explainAsked.current = new Set();
    setRunId(null);

    try {
      // ONE request. The engine parses the sentence and returns the parse
      // with the results; the filter chips are derived from that. A separate
      // preview round trip used to add a parser call (~4 s) before the
      // search even started (2026-10-13).
      await runResultsFetch(q, overrideFilters ?? null, null, 1, null, requestId);
      if (requestId !== activeRequestRef.current) return;
      burstRetryRef.current = 0;
      fetchSearchUsage().then((u) => u && setUsage(u));
    } catch (err: unknown) {
      if (requestId !== activeRequestRef.current) return;
      if (err instanceof SearchLimitError) {
        if (err.usage) setUsage(err.usage);
        if (err.code === "burst" && err.retryAfterMs <= 30_000 && burstRetryRef.current < 2) {
          burstRetryRef.current += 1;
          toast.info(err.message);
          setTimeout(() => {
            if (requestId === activeRequestRef.current) runFullSearch(q, overrideFilters);
          }, Math.max(err.retryAfterMs, 3000));
          return;
        }
        burstRetryRef.current = 0;
        toast.warning(err.message, { duration: 8000 });
        setSearchPhase("error");
        return;
      }
      console.error("Search error:", err);
      const msg = err instanceof Error ? err.message : "Search failed";
      toast.error(msg);
      setSearchPhase("error");
    }
  };

  /** The editor's filter values as the engine's parse implies them. */
  const filtersFromParsed = (parsed: Record<string, any>): ParsedFilters => {
    const specialties: string[] = parsed.specialties || (parsed.specialty ? [parsed.specialty] : []);
    return {
      job_titles: parsed.job_titles || [],
      locations: locationLabelsFromParsed(parsed),
      companies: parsed.current_companies || parsed.companies || [],
      // Keyword chips that only re-spell a specialty are not shown: they
      // are not extra requirements, and they made specialty edits no-ops.
      keywords: dropSpecialtyEchoes(parsed.required_keywords || parsed.keywords || [], specialties),
      experience_years: parsed.min_years_experience || null,
      specialties,
      role_class: parsed.role_class || (Array.isArray(parsed.role_classes) ? parsed.role_classes[0] : null) || null,
      employment_model: parsed.employment_model || null,
    };
  };

  const runResultsFetch = async (
    q: string,
    // null on a fresh search: the engine parses and the chips follow its parse.
    f: ParsedFilters | null,
    parsed: Record<string, unknown> | null,
    targetPage: number,
    token: string | null,
    requestId = activeRequestRef.current,
  ) => {
    const data = await invokeSearchPeople({
        query: q,
        ...(f && parsed
          ? {
            filters: {
              job_titles: f.job_titles,
              companies: f.companies,
              keywords: f.keywords,
              specialties: f.specialties,
              locations: f.locations,
              experience_years: f.experience_years ?? null,
              role_class: f.role_class ?? null,
              employment_model: f.employment_model ?? null,
            },
            parsed,
          }
          : {}),
        page: targetPage - 1,
        size: pageSize,
        scroll_token: targetPage > 1 ? token : null,
        // The recruiter's ordered criteria, so a refine or page keeps them (6.1).
        ...(rankingRef.current.length > 0 ? { ranking_criteria: rankingRef.current } : {}),
    });

    if (requestId !== activeRequestRef.current) return;
    if (data?.error) throw new Error(data.error);

    // A fresh search: adopt the engine's parse so the chips and the editor
    // show exactly what was enforced, and later edits re-send it.
    if (!f || !parsed) {
      const engineParsed = (data.parsed && typeof data.parsed === "object" ? data.parsed : {}) as Record<string, unknown>;
      setParsedPayload(engineParsed);
      setFilters(f ?? filtersFromParsed(engineParsed));
    }

    if (data?.broad_search === true) {
      const broadTotal = Number(data.broad_total ?? data.provider_total ?? data.total ?? 0);
      setBroadSearch({ total: broadTotal, roleLabel: String(data.broad_role ?? "clinicians") });
      setProviderTotal(broadTotal);
      setTotal(broadTotal);
      setTotalIsEstimate(false);
      setCandidates([]);
      setHiddenCandidates([]);
      setRevealedCount(0);
      setBrowsableTotal(0);
      setResultsTab("results");
      setPage(1);
      setSearchPhase("done");
      if (targetPage === 1) addEntry(q, 0);
      return;
    }
    setBroadSearch(null);

    // Criterion titles for the per-candidate results (spec 3.3).
    const criterionMeta = new Map<string, { title: string; group: "required" | "preferred" }>();
    for (const c of (Array.isArray(data.required_criteria) ? data.required_criteria : []) as Array<Record<string, any>>) {
      if (c?.id) criterionMeta.set(String(c.id), { title: String(c.label ?? c.id), group: "required" });
    }
    for (const c of (Array.isArray(data.ranking_criteria) ? data.ranking_criteria : []) as Array<Record<string, any>>) {
      if (c?.id) criterionMeta.set(String(c.id), { title: String(c.title || c.text || c.id), group: "preferred" });
    }
    const serverRanking: RankingCriterion[] = ((Array.isArray(data.ranking_criteria) ? data.ranking_criteria : []) as Array<Record<string, any>>)
      .filter((c) => c?.id)
      .map((c, i) => ({
        id: String(c.id), text: String(c.text ?? c.title ?? c.id), title: String(c.title || c.text || c.id),
        position: i, must_have: c.must_have === true, origin: (c.origin ?? "parsed") as RankingCriterion["origin"],
        kind: c.kind, source_criterion_id: c.source_criterion_id,
      }));
    setRanking(!f || !parsed ? serverRanking : mergeRanking(rankingRef.current, serverRanking, removedRef.current));
    if (typeof data.run_id === "string") setRunId(data.run_id);
    setProviderTotal(typeof data.provider_total === "number" ? data.provider_total : null);
    if (Array.isArray(data.suggested_criteria) && data.suggested_criteria.length > 0) {
      setServerSuggestions(data.suggested_criteria.filter((x: unknown): x is string => typeof x === "string"));
    } else if (!f || !parsed) setServerSuggestions([]);
    setRequiredCriteria(((Array.isArray(data.required_criteria) ? data.required_criteria : []) as Array<Record<string, any>>)
      .filter((c) => c?.id).map((c) => ({ id: String(c.id), kind: String(c.kind ?? ""), label: String(c.label ?? c.id), subspecialty: !!(c.value && typeof c.value === "object" && !Array.isArray(c.value) && c.value.subspecialty) })));
    setCantCheck(((Array.isArray(data.cant_check) ? data.cant_check : []) as Array<Record<string, any>>)
      .filter((c) => c?.id).map((c) => ({ id: String(c.id), label: String(c.label ?? c.id) })));
    const mapRow = (r: Record<string, any>): Candidate => ({
      // The engine sends numeric ids; saved rows store them as text.
      id: String(r.id),
      full_name: r.full_name || "",
      title: r.job_title || null,
      current_employer: r.job_company_name || null,
      location: [r.location_locality, r.location_region].filter(Boolean).join(", ") || null,
      linkedin_url: r.linkedin_url || null,
      email: r.email || r.emails?.[0] || null,
      phone: r.phone || r.phone_numbers?.[0] || null,
      skills: r.all_skills || r.skills || [],
      avg_tenure_months: null,
      industry: r.job_company_industry || r.industry || null,
      company_size: r.job_company_size || null,
      preview: false,
      has_email: !!(r.email || (r.emails?.length || 0) > 0),
      has_phone: !!(r.phone || (r.phone_numbers?.length || 0) > 0),
      has_skills: (r.skills?.length || 0) > 0,
      has_experience: (r.experience_history?.length || r.experience?.length || 0) > 0,
      match_score: r.relevance_score ?? 75,
      profile_pic_url: r.profile_pic_url || null,
      company_logo_url: r.job_company_logo_url || null,
      company_domain: r.job_company_domain || null,
      military_affiliation: (r.military_affiliation as string | null | undefined) ?? null,
      location_note: (r.location_note as string | null | undefined) ?? null,
      inferred_salary: null,
      years_experience: r.clinical_experience_years ?? r.years_experience ?? r.inferred_years_experience ?? null,
      active_practice_years: r.active_practice_years ?? null,
      clinical_experience_years: r.clinical_experience_years ?? r.years_experience ?? null,
      training_years: r.training_years ?? null,
      active_practice_since: r.active_practice_since ?? null,
      clinical_experience_since: r.clinical_experience_since ?? null,
      training_since: r.training_since ?? null,
      experience_basis: r.experience_basis ?? null,
      experience_evidence: r.experience_evidence ?? null,
      clinical_skills: r.clinical_skills || [],
      has_contact_info: r.has_contact_info || false,
      summary: r.summary || r.headline || null,
      audit_verdict: r.audit_verdict ?? null,
      audit_reason: r.audit_reason ?? null,
      audit_evidence: r.audit_evidence ?? null,
      audit_score: r.audit_score ?? null,
      match_scope: r.match_scope ?? null,
      stage_fit: r.stage_fit ?? null,
      stage_evidence: r.stage_evidence ?? null,
      stated_pgy_years: Array.isArray(r.stated_pgy_years) ? r.stated_pgy_years : [],
      resident_year_tier: typeof r.resident_year_tier === "number" ? r.resident_year_tier : null,
      employment_model: r.employment_model ?? null,
      employment_model_evidence: r.employment_model_evidence ?? null,
      military_evidence: r.military_evidence ?? null,
      evidence_snippet: r.evidence_snippet ?? null,
      soft_matches: r.soft_matches ?? [],
      criteria_results: (Array.isArray(r.criteria_results) ? r.criteria_results : []).map((x: Record<string, any>): CandidateCriterionResult => ({
        ...(x as CandidateCriterionResult),
        title: criterionMeta.get(String(x.criterion_id))?.title ?? String(x.criterion_id),
        group: criterionMeta.get(String(x.criterion_id))?.group ?? "preferred",
      })),
      match_rate: r.match_rate ?? null,
      set_aside_reason: r.set_aside_reason ?? null,
      set_aside_note: r.set_aside_note ?? null,
      raw: r,
    });
    // The engine returns EVERY kept row; this page paginates in the browser.
    // (A second server request re-read the cache, re-graded, and came up
    // empty — 2026-10-13.)
    const mapped: Candidate[] = (data.results || []).map(mapRow);
    const hidden: Candidate[] = (data.hidden_results || []).map(mapRow);

    setCandidates(mapped);
    setHiddenCandidates(hidden);
    if (targetPage === 1) setResultsTab("results");
    setTotal(mapped.length);
    setTotalIsEstimate(false);
    setFilteredBreakdown(data.filtered && typeof data.filtered === "object" ? data.filtered : null);
    setBrowsableTotal(mapped.length);
    setHasMore(false);
    setScrollToken(null);
    setGeoScope(data.geo_scope || null);
    setCompanyScope(data.company_scope || null);
    setPage(1);
    setSearchPhase("done");
    if (targetPage === 1) addEntry(q, mapped.length);

    // Results are ready now: never gate them behind a reveal timer.
    setRevealedCount(Math.min(mapped.length, pageSize));
  };

  const handleSaveCandidates = async (
    toSave: Candidate[],
    contact?: { email: string | null; phone: string | null },
    target?: { id: string; name: string },
  ) => {
    if (toSave.length === 0) return;
    const destId = target?.id ?? projectId;
    const destName = target?.name ?? project?.name ?? "project";
    if (!destId) {
      // Not in a project: ask which one to save into.
      setPendingSave({ candidates: toSave, contact });
      return;
    }
    try {
      const count = await addCandidates.mutateAsync({
        projectId: destId,
        candidates: toSave.map((c) => ({
          full_name: c.full_name,
          title: c.title,
          current_employer: c.current_employer,
          location: c.location,
          linkedin_url: c.linkedin_url,
          email: contact?.email || c.email,
          phone: contact?.phone || c.phone,
          skills: c.skills,
          avg_tenure_months: c.avg_tenure_months,
          person_id: c.id,
          // Full search-row payload so the drawer can show experience and
          // education for saved contacts without a fresh enrichment call.
          raw_data: c.raw ?? null,
        })),
      });
      toast.success(`${count} candidate${count === 1 ? "" : "s"} saved to "${destName}"`);
      setSelected(new Set());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save candidates";
      toast.error(msg);
    }
  };

  // Paging is local: every kept row is already here. No request, no drip.
  const handlePageChange = (newPage: number) => {
    const lastPage = Math.max(1, Math.ceil(displayRows.length / pageSize));
    const next = Math.min(Math.max(1, newPage), lastPage);
    setPage(next);
    setRevealedCount(candidates.length);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleReset = () => {
    // Invalidate an in-flight request before clearing the screen; its response
    // must not repopulate a search the recruiter explicitly left.
    activeRequestRef.current += 1;
    autoRanRef.current = false;
    burstRetryRef.current = 0;
    removedRef.current = new Set();
    explainAsked.current = new Set();
    setStep("hero");
    setHeroFocusKey((key) => key + 1);
    setQuery("");
    setBroadSearch(null);
    setFilters(EMPTY_FILTERS);
    setParsedPayload(null);
    setCandidates([]);
    setRevealedCount(0);
    setTotal(0);
    setTotalIsEstimate(false);
    setProviderTotal(null);
    setFilteredBreakdown(null);
    setBrowsableTotal(0);
    setHiddenCandidates([]);
    setHasMore(false);
    setPage(1);
    setSelected(new Set());
    setDrawerCandidate(null);
    setScrollToken(null);
    setGeoScope(null);
    setCompanyScope(null);
    setSpecialtyFunnel(null);
    setResultsTab("results");
    setAnalyticsFilter(null);
    setTableSort(null);
    setRunId(null);
    setRanking([]);
    setRequiredCriteria([]);
    setCantCheck([]);
    setServerSuggestions([]);
    setChecks({});
    setExplanations({});
    setDetailsOpen(false);
    setFilterEditorOpen(false);
    setCriteriaOpen(false);
    setSearchPhase("idle");
  };

  const handleEditQuery = () => {
    // Keep the exact wording and put the cursor at its end for a quick edit.
    activeRequestRef.current += 1;
    setStep("hero");
    setHeroFocusKey((key) => key + 1);
    setSearchPhase("idle");
  };

  useEffect(() => {
    const reset = () => handleReset();
    window.addEventListener(SEARCH_RESET_EVENT, reset);
    return () => window.removeEventListener(SEARCH_RESET_EVENT, reset);
    // The listener only uses stable state setters and request refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);


  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const visible = visibleCandidates.filter((c) => !savedIds.has(c.id)).map((c) => c.id);
    const allSelected = visible.length > 0 && visible.every((id) => selected.has(id));
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(visible));
  };

  const selectedCandidates = ranked.kept.filter((c) => selected.has(c.id));

  // Derive UI bits from current state
  const reasoningLines = buildReasoningLines({
    rawQuery: query,
    filters,
    parsed: parsedPayload,
    total,
    shownCount: candidates.length,
    geoExpanded: !!geoScope?.geo_expanded,
    errored: searchPhase === "error",
    searchComplete: searchPhase === "done",
  });
  const activeFilters: ActiveFilter[] = classifyFilters(query, filters);

  // Compact filter summary for the condensed reasoning line.
  // Show first 3 labels, then "+N more" if there are extras.
  const buildFilterSummary = (filters: ActiveFilter[]): string => {
    if (filters.length === 0) return "";
    const labels = filters.map((f) => f.label);
    if (labels.length <= 3) return labels.join(", ");
    return `${labels.slice(0, 3).join(", ")} +${labels.length - 3} more`;
  };

  // Visible candidates: the current page's slice; page 1 drips in on a new search.
  const pageSlice = displayRows.slice((page - 1) * pageSize, page * pageSize);
  const visibleCandidates = page === 1 ? pageSlice.slice(0, revealedCount) : pageSlice;
  const visibleKey = visibleCandidates.map((c) => c.id).join(",");
  const scoredKey = ranking.filter((c) => !c.pending).map((c) => c.id).join(",");
  useEffect(() => {
    if (searchPhase === "done" && scoredKey) requestExplanations(visibleCandidates);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey, scoredKey, searchPhase, runId]);
  const skeletonCount = searchPhase === "running" ? Math.max(0, 10 - revealedCount) : 0;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Project context header */}
        <div className="flex flex-wrap items-center gap-3">
          {projectId && (
            <button
              onClick={() => navigate(`/projects/${projectId}`)}
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to candidates
            </button>
          )}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Project:</span>
            <Select
              value={projectId ?? NO_PROJECT}
              onValueChange={(v) => {
                if (v === NEW_PROJECT) { setNewName(""); setNewOpen(true); return; }
                navigate(v === NO_PROJECT ? "/search" : `/projects/${v}/search`);
              }}
            >
              <SelectTrigger className="h-8 w-[220px] max-w-[60vw] text-sm">
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_PROJECT}>+ Create new project</SelectItem>
                <SelectItem value={NO_PROJECT}>None (not in a project)</SelectItem>
                {allProjects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" className="h-8" onClick={() => { setNewName(""); setNewOpen(true); }}>
              <Plus className="h-3.5 w-3.5 mr-1" /> New project
            </Button>
          </div>
          {usage && (
            <span className="ml-auto text-xs text-muted-foreground" title="Paging through results and repeating a search don't count.">
              Daily searches: {usage.used} / {usage.limit}
            </span>
          )}
        </div>

        {usage && usage.used >= usage.limit - 10 && (
          <div className="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground">
            {usage.used >= usage.limit
              ? `You've used all ${usage.limit} new searches for today. Limits refresh at midnight UTC, you can still page through results.`
              : `You've used ${usage.used} of your ${usage.limit} daily searches. Daily limits refresh at midnight UTC.`}
          </div>
        )}

        {step === "hero" && (
          <SearchHero
            onSearch={startSearch}
            loading={createProject.isPending}
            projectName={project?.name ?? null}
            initialQuery={query}
            focusKey={heroFocusKey}
          />
        )}

        {step === "results" && (
          <div className="space-y-5">
            {searchPhase === "done" && keptCount > 0 && (
              <div className="sticky top-14 z-30 flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 bg-background/80 px-4 py-3 shadow-sm backdrop-blur-xl">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold tracking-tight text-foreground">{keptCount} candidates</p>
                  <p className="truncate text-[13px] text-muted-foreground">{query}</p>
                </div>
                <Button size="sm" variant="outline" className="h-8" onClick={handleEditQuery}>Edit search</Button>
                <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={handleReset}><RotateCcw className="h-3.5 w-3.5" /> New search</Button>
                <Button size="sm" variant="outline" className="h-8" onClick={() => setCriteriaOpen(true)}>Edit ranking</Button>
                <Button size="sm" variant="ghost" className="h-8" onClick={() => setDetailsOpen((v) => !v)}>
                  {detailsOpen ? "Hide details" : "Search details"}
                </Button>
              </div>
            )}
            {!broadSearch && (searchPhase !== "done" || keptCount === 0 || detailsOpen) && (<>
            <AgentReasoningPanel
              query={query}
              lines={reasoningLines}
              streaming={searchPhase === "running"}
              onEditQuery={handleEditQuery}
              errored={searchPhase === "error"}
              done={searchPhase === "done"}
              totalCount={total}
              totalIsEstimate={totalIsEstimate}
              filterSummary={buildFilterSummary(activeFilters)}
              onRefine={() => { setFilterFocus(null); setFilterEditorOpen(true); }}
            />

            {searchPhase === "done" && (
              <QueryReadback
                query={query}
                filters={filters}
                required={requiredCriteria}
                ranking={ranking}
                cantCheck={cantCheck}
                keptCount={keptCount}
                suggestions={rankingSuggestions}
                onAddSuggestion={(text) => {
                  setRanking([...ranking, { id: newCriterionId(), text, title: shortTitle(text), position: ranking.length, must_have: false, origin: "suggested", pending: true }]);
                  setCriteriaOpen(true);
                }}
                onOpenFilter={(field) => { setFilterFocus(field ?? null); setFilterEditorOpen(true); }}
                onOpenCriteria={() => setCriteriaOpen(true)}
                onReset={handleReset}
              />
            )}
            </>)}


            {/* Animated dot-network loader while results stream in */}
            {skeletonCount > 0 && <SearchNetworkLoader />}

            {searchPhase === "done" && keptCount > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto border-b border-border/60" role="tablist" aria-label="Search views">
                {(["results", "analytics"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={resultsTab === t}
                    onClick={() => setResultsTab(t)}
                    className={cn(
                      "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                      resultsTab === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t === "results" ? "Results" : "Analytics"}
                    {t === "results" && (
                      <> <span className="tabular-nums text-muted-foreground">{keptCount}</span></>
                    )}
                  </button>
                ))}
              </div>
            )}


            {resultsTab === "analytics" && searchPhase === "done" && (
              <SearchAnalytics
                data={analytics}
                candidates={ranked.kept}
                onAddCriteria={() => setCriteriaOpen(true)}
                onFilter={(fl) => { setAnalyticsFilter(fl); setPage(1); setRevealedCount(Number.MAX_SAFE_INTEGER); setResultsTab("results"); }}
              />
            )}

            {resultsTab === "results" && analyticsFilter && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm" role="status">
                <span className="min-w-0">
                  Showing {displayRows.length} {displayRows.length === 1 ? "profile" : "profiles"}:{" "}
                  <span className="font-medium">{analyticsFilter.label}</span>
                </span>
                <button type="button" onClick={() => { setAnalyticsFilter(null); setPage(1); }} className="font-medium text-primary hover:underline">Clear filter</button>
              </div>
            )}

            {resultsTab === "results" && visibleCandidates.length > 0 && (
              <SearchResults
                query={query}
                candidates={visibleCandidates}
                total={displayRows.length}
                totalIsEstimate={totalIsEstimate}
                selected={selected}
                savedIds={savedIds}
                projectName={project?.name}
                filters={filters}
                onToggleSelect={toggleSelect}
                onToggleSelectAll={toggleSelectAll}
                onClearSelection={() => setSelected(new Set())}
                onOpenCandidate={setDrawerCandidate}
                onSaveBulk={() => handleSaveCandidates(selectedCandidates)}
                onAddToCampaignBulk={() => toast.info("Campaign builder integration coming soon")}
                onEditFilters={() => setFilterEditorOpen(true)}
                onNewSearch={handleReset}
                onSubmitQuery={runFullSearch}
                page={page}
                pageSize={pageSize}
                browsableTotal={displayRows.length}
                view={view}
                onViewChange={setView}
                ranking={ranking}
                requiredCriteria={requiredCriteria}
                onReorderRanking={setRanking}
                tableSort={tableSort}
                onTableSortChange={(st) => { setTableSort(st); setPage(1); }}
                criterionChecks={checks}
                onRetryCriterion={(id) => applyCriteria(id)}
                onReview={(c) => { setReviewStartId(c?.id ?? displayRows[0]?.id ?? null); setReviewOpen(true); }}
                onAddCriteria={() => setCriteriaOpen(true)}
                hasMore={hasMore}
                onPageChange={handlePageChange}
                isSaving={addCandidates.isPending}
                isLoading={searchPhase === "running"}
                geoScope={geoScope as any}
                companyScope={companyScope as any}
              />
            )}


            {searchPhase === "done" && broadSearch && (
              <BroadSearchPanel
                query={query}
                total={broadSearch.total}
                roleLabel={broadSearch.roleLabel}
                onSearch={runFullSearch}
                onReset={handleReset}
              />
            )}

            {/* Zero-result helper after stream completes */}
            {searchPhase === "done" && !broadSearch && keptCount === 0 && (
              <div className="rounded-xl border border-border/50 bg-card/40 p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  No matches. Open{" "}
                  <button
                    onClick={() => setFilterEditorOpen(true)}
                    className="font-medium text-primary hover:underline"
                  >
                    Refine
                  </button>{" "}
                  to loosen your filters.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <FilterEditor
        open={filterEditorOpen}
        onOpenChange={setFilterEditorOpen}
        filters={filters}
        onFiltersChange={(next) => {
          setFilters(next);
          // re-run on change
          const requestId = ++activeRequestRef.current;
          setBroadSearch(null);
          setSearchPhase("running");
          setCandidates([]);
          setRevealedCount(0);
          runResultsFetch(query, next, parsedPayload, 1, null, requestId).catch((err) => {
            if (requestId !== activeRequestRef.current) return;
            console.error(err);
            setSearchPhase("error");
            toast.error(err instanceof Error ? err.message : "Search failed");
          });
        }}
        total={keptCount}
        focusField={filterFocus}
      />

      <CriteriaPanel
        open={criteriaOpen}
        onOpenChange={setCriteriaOpen}
        ranking={ranking}
        onChange={setRanking}
        suggestions={rankingSuggestions}
        onApply={() => applyCriteria()}
        checking={Object.values(checks).some((c) => c.state === "checking")}
      />

      <ReviewMode
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        candidates={displayRows}
        startId={reviewStartId}
        ranking={ranking}
        savedIds={savedIds}
        onShortlist={(c) => handleSaveCandidates([c])}
        onNeedExplanations={requestExplanations}
      />

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display">New project</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="e.g. ICU Nurses - Q1 Hiring"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreateProject()}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateProject} disabled={!newName.trim() || createProject.isPending}>
              {createProject.isPending ? "Creating..." : "Create project"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SaveToProjectDialog
        open={!!pendingSave}
        onOpenChange={(open) => !open && setPendingSave(null)}
        candidates={pendingSave?.candidates ?? []}
        onPick={async (id, name) => {
          if (!pendingSave) return;
          await handleSaveCandidates(pendingSave.candidates, pendingSave.contact, { id, name });
          setPendingSave(null);
        }}
      />

      <CandidateDrawer
        open={!!drawerCandidate}
        onOpenChange={(open) => !open && setDrawerCandidate(null)}
        candidate={drawerCandidate}
        projectId={projectId}
        isSaved={drawerCandidate ? savedIds.has(drawerCandidate.id) : false}
        isSavingCandidate={addCandidates.isPending}
        onSaveCandidate={drawerCandidate ? (contact) => handleSaveCandidates([drawerCandidate], contact) : undefined}
        savedContactId={
          drawerCandidate
            ? existingCandidates.find((c) =>
                c.person_id === String(drawerCandidate.id) ||
                (!!drawerCandidate.linkedin_url && normLinkedin(c.linkedin_url) === normLinkedin(drawerCandidate.linkedin_url)),
              )?.id ?? null
            : null
        }
        filters={filters}
        onPrev={() => {
          if (!drawerCandidate) return;
          const idx = visibleCandidates.findIndex((c) => c.id === drawerCandidate.id);
          if (idx > 0) setDrawerCandidate(visibleCandidates[idx - 1]);
        }}
        onNext={() => {
          if (!drawerCandidate) return;
          const idx = visibleCandidates.findIndex((c) => c.id === drawerCandidate.id);
          if (idx >= 0 && idx < visibleCandidates.length - 1) {
            setDrawerCandidate(visibleCandidates[idx + 1]);
          }
        }}
        hasPrev={!!drawerCandidate && visibleCandidates.findIndex((c) => c.id === drawerCandidate.id) > 0}
        hasNext={
          !!drawerCandidate &&
          visibleCandidates.findIndex((c) => c.id === drawerCandidate.id) < visibleCandidates.length - 1
        }
      />
    </AppLayout>
  );
}
