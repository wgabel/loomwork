# Roadmap

1. **Foundation** — normalized hierarchy, deterministic radial scene, synthetic 1k/10k data, camera, search, focus, collapse, unit tests and benchmark.
2. **Canvas quality** — browser frame timing, representative desktop/mobile tests, touch pinch and keyboard navigation, stable expansion layout, semantic clusters, selection history, minimap if useful, renderer comparison if needed.
3. **Organization editing** — create/rename/move entities via commands, validate containment, undo/redo, optimistic revisions and persistence. Distinguish person identity from team membership.
4. **Work management** — tasks with title/status/owner, team queue and personal queue, dependencies, comments and activity; canvas overlays instead of mandatory separate screens. Add optional list and board projections of the same model.
5. **Collaboration and security** — authenticated tenant-scoped backend, permissions, audit trail, concurrent edits, import/export and deployment.

Each phase should deliver a usable vertical slice with tests. Avoid recreating Jira administration and configuration by default. Work items should be quick to create, inspect and update; visible complexity must be proportional to the user's task.

Cross-cutting requirements: every view is a projection of shared entities with animated transitions; every business operation must have a headless command/query contract and a CLI adapter. The local CLI supports add, rename and move now. Browser editing, deployment, browser-scale morph benchmarks, virtualized table controls and additional projections remain follow-up work.

Work management v1: project creation/editing, task creation/editing, team/person assignment, status, dependency validation and contextual inspector queues plus optional open-count canvas overlay. Next: task/project-centric projection, filtering and richer assignment workflows, followed by comments/activity and security.
