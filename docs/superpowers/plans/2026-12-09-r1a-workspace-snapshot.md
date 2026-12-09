# R1a Workspace Snapshot Acceptance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax.

**Goal:** Make snapshot hydration and generation/revision acceptance authoritative in one application module, without changing user-visible behavior.

**Architecture:** Extend existing `src/application/workspace-state.js` with `hydrateWorkspace(snapshot)` and a small `WorkspaceSync` instance that tracks generation and accepted revision. No transport, timers, DOM, navigation or persistence in this coordinator. Reuse Organization validation and Workspace.replaceOrganization. Existing executeWorkspace uses the same hydration function; main owns the editor/camera busy guards, selection and UI effects.

**Tech stack:** Existing ES modules, node:test, native DOM, SQLite/IndexedDB, Playwright. No packages.

**Spec:** docs/ARCHITECTURE_MAINTAINABILITY_AUDIT_2026-12-09.md R1; docs/MAINTAINABILITY_R0_BASELINE_2026-12-09.md.

## Task 1 — Characterize the new application seam
- [ ] Add focused tests in test/browser-workspace.test.js for hydrateWorkspace and WorkspaceSync. Baseline browser behavior is already covered by PRs #24–26. Test default null collections, retained domain validation, revision 0 on initial load, equal-refresh rejection vs equal-command acceptance, older revisions rejected, obsolete dataset generations rejected, failure to apply/hydrate leaving revision unchanged, and deferred response ordering.
- [ ] Run npm test; confirm new API tests fail because it is not implemented, not because of fixture errors. Do not modify production code before red evidence.

## Task 2 — Minimal implementation
- [ ] In workspace-state.js export hydrateWorkspace(snapshot): construct Organization with records, relationships??[], work??{}; reuse in executeWorkspace. Export WorkspaceSync with read-only generation/revision, beginDataset() (increments generation, resets revision to null), isCurrent(token), accept(token,snapshot,apply,{allowEqual=false}={}) => boolean. Reject obsolete generation before hydration; reject equal/older refresh; reject older command only. Invoke apply(organization) synchronously and record revision only after successful return. Null revision permits initial load.
- [ ] Run unit tests. Verify no domain mutation or alternate command contract.
- [ ] Replace main.js module revision/loading variables with one WorkspaceSync instance. Initial load, command responses and refresh use accept; still gate current dataset via DOM where previously done. Keep async client, polling cadence, selection/add-root behavior, busy/drag/transition guards, status strings, load fallback and stale error guards unchanged. No new UI or general request framework.
- [ ] Run npm test, npm run benchmark, npm run build:pages, npm run benchmark:browser. Compare regression checks and timings against R0 (not a hard FPS gate). Inspect diff, request review if available, record actual evidence. Keep PR open until green.

## Acceptance
One snapshot hydration implementation, one client revision/generation owner; no duplication of domain rules; old requests cannot overwrite newer accepted data, current errors remain visible, same selected node and camera/editor policies. CLI, SQLite, IndexedDB and both browser hosting modes must continue to pass. No dependency or deployment workflow changes. Separate later R1b command JSDoc contract work and any newly discovered behavior bugs.

## Rollback
Revert only this PR; no persisted data format changes. Do not remove characterization tests or revert the separate PR #26 bugfix.

## Constraints
Local checkout has previously failed DNS. Use exact GitHub CI head results; no claim of local execution or independent reviewer if unavailable. Full AST-aware reachability still outstanding, no dead-code deletion in this slice.
