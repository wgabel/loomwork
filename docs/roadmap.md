# Roadmap

1. **Foundation** — normalized hierarchy, deterministic radial scene, synthetic 1k/10k data, camera, search, focus, collapse, unit tests and benchmark.
2. **Canvas quality** — browser frame timing, representative desktop/mobile tests, touch pinch and keyboard navigation, stable expansion layout, semantic clusters, selection history, minimap if useful, renderer comparison if needed.
3. **Organization editing** — create/rename/move entities via commands, validate containment, undo/redo, optimistic revisions and persistence. Distinguish person identity from team membership.
4. **Work management** — tasks with title/status/owner, team queue and personal queue, dependencies, comments and activity; canvas overlays instead of mandatory separate screens. Add optional list and board projections of the same model.
5. **Collaboration and security** — authenticated tenant-scoped backend, permissions, audit trail, concurrent edits, import/export and deployment.

Each phase should deliver a usable vertical slice with tests. Avoid recreating Jira administration and configuration by default. Work items should be quick to create, inspect and update; visible complexity must be proportional to the user's task.

Cross-cutting requirements: every view is a projection of shared entities with animated transitions; every business operation must have a headless command/query contract and a CLI adapter. The local CLI supports add, rename and move now. Browser editing, deployment, browser-scale morph benchmarks, virtualized table controls and additional projections remain follow-up work.

Work management v1: project creation/editing, task creation/editing, team/person assignment, status, dependency validation and contextual inspector queues plus optional open-count canvas overlay. Next: task/project-centric projection, filtering and richer assignment workflows, followed by comments/activity and security.


## Revised direction: cognitive accessibility and context

Prioritize professional contacts and responsibilities, project journals and contextual retrieval over recreating Jira administration. First validate Companies → Projects → History atlas navigation with separate zoomable layers, retained context, visual compression and a vertical rail. Next: implement real journal entries with automatic timestamp/local calendar context, optional titles, person/project links, privacy-safe persistence/export; then project steps and explicit contributors, context-preserving navigation history and cross-layer note references. Validate with users, including those sensitive to motion or information density.

## Canvas-first inspection and semantic zoom

The approved UI refinement sequence is tracked in [Canvas-first inspection roadmap](design/CANVAS_FIRST_ROADMAP.md). Prioritize contextual actions and explicit editor over automatic inspector opening, then semantic label detail, entity-specific context, real professional-memory data and spatial annotations. Preserve the existing atlas, stable positions and shared command contracts. See the roadmap for slice-level evidence and status.


## Local-first persistence

SQLite for laptop/server + IndexedDB for Pages, shared record/command boundary, transactional revisions, no runtime dependencies. Follow-ups: explicit versioned export/import between editions, consistent backups (including visual preferences if requested), storage quota/eviction recovery, actual journal and attachment storage. Do not add a cloud service merely to support Pages. The two editions have independent data until an explicit transfer/synchronization feature exists.

## Maintainability and architectural refactoring
See [Architecture and maintainability audit (2026-12-09)](ARCHITECTURE_MAINTAINABILITY_AUDIT_2026-12-09.md) for prioritized evidence, alternatives, regression risks, acceptance criteria and verification gates. Keep refactoring separate from product features; establish R0 baseline before invasive changes. The generic Structure hierarchy and dual database decisions remain authoritative.


**Current priority (2026-12-16):** [consolidate editor and canvas lifecycles](superpowers/plans/2026-12-16-consolidate-ui-lifecycles.md) before further UI expansion. The earlier audit's ownership findings remain relevant even though some underlying primitives are now shared. Start with one docked note editor across Structure and History, migrate task editing to the same host, then consolidate active editor/viewport lifecycle. Preserve the domain/CLI/storage contracts.

## Approved next direction: visual memory

See [Visual memory roadmap](design/VISUAL_MEMORY_ROADMAP.md) for the approved exploration redesign, database-backed rich screenshot notes, self-contained export, standalone/shared todos, contextual markers and visual summaries. Deliver in the ordered testable slices there; do not treat later features as implemented.
