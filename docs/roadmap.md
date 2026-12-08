# Roadmap

1. **Foundation** — normalized hierarchy, deterministic radial scene, synthetic 1k/10k data, camera, search, focus, collapse, unit tests and benchmark.
2. **Canvas quality** — browser frame timing, representative desktop/mobile tests, touch pinch and keyboard navigation, stable expansion layout, semantic clusters, selection history, minimap if useful, renderer comparison if needed.
3. **Organization editing** — create/rename/move entities via commands, validate containment, undo/redo, optimistic revisions and persistence. Distinguish person identity from team membership.
4. **Work management** — tasks with title/status/owner, team queue and personal queue, dependencies, comments and activity; canvas overlays instead of mandatory separate screens. Add optional list and board projections of the same model.
5. **Collaboration and security** — authenticated tenant-scoped backend, permissions, audit trail, concurrent edits, import/export and deployment.

Each phase should deliver a usable vertical slice with tests. Avoid recreating Jira administration and configuration by default. Work items should be quick to create, inspect and update; visible complexity must be proportional to the user's task.
