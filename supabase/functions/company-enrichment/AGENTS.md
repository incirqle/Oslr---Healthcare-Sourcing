# company-enrichment

- Talent Flow counting lives in `company-enrichment/flow-report.ts` (title families, lanes) with `classifyAll(..., { flow: true })`; bump `FLOW_RULES` there and in `src/lib/talent-flow.ts` when a rule changes what a report holds, and the page offers an in-place update. Why: saved reports are immutable snapshots, so old rules must be visible and upgradable, and the company panel keeps its stricter default.
