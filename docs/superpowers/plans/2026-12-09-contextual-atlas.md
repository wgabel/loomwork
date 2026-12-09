# Contextual atlas implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans or subagent-driven-development, with TDD and verification-before-completion.

**Goal:** Structure, Projects and History are contextual perspectives on one workspace.
**Architecture:** Keep Structure containment, project ownership/participation and history references distinct. Reuse the revisioned command boundary, shared row mapping, viewport runtime and layer deck.
**Tech stack:** Existing dependency-free JavaScript, Node test, SQLite and IndexedDB.
**Spec:** Approved user design, 2026-12-09; docs/PROJECT_CONTEXT.md and docs/design/motion-system.md.

## Constraints and review
- Do not infer individual participation from ancestor assignment. Root selection means that root, not all independent roots.
- History stored once; explicit typed refs can point to nodes, projects and tickets. No fictional associations.
- Direct = exact entity, Branch = descendants and relevant project/ticket context; All = no filter. Keep navigation anchor separate from ownership.
- Preserve stable identities, keyboard access, reduced motion and per-layer camera poses; no per-node DOM or frame-by-frame layout.
- Test invalid references, multiple matches, unrelated roots, old database upgrade, stale revision, refresh and empty views.

## Slice A — persistent context contracts
- [x] RED: test/context-history.test.js exercises shared queries, explicit participants, validated history commands and row roundtrip. Test API/CLI and database reopen.
- [x] GREEN: src/domain/history.js and Organization aggregate; extend existing WorkPortfolio with optional participantIds; application commands and atlas-query; workspace-state and workspace-rows; SQLite/IndexedDB additive tables; CLI options.
- [x] Verify final head npm test, check:architecture, benchmark, build:pages, benchmark:browser. No UI change required for this slice.

## Slice B — actual atlas context navigation and capture
- [x] Test explicit root vs All, direct Structure→History vs project/ticket→History, scope switch, stale selection and no fictional notes.
- [x] Adapt atlas-controller, atlas-layout, shared inspector/editor session, history capture and reference editing. Use actual timestamps and local calendar dates; retain explicit all-scope escape. Empty state offers capture.
- [x] Test saved edits/refresh/reopen through actual browser and API, both storage adapters; update docs.

## Slice C — motion and visual cues
- [x] Browser tests for stable anchor identity and camera restoration across forward/back, rapid reversals, mobile and reduced motion.
- [x] Use existing LayerDeck motion and viewport runtime, single contextual anchor (not duplicate domain record). Position in reserved side strip, mobile top; interrupt from current geometry. Shared project/history count query and zoom-aware canvas/folder indicators. No new framework.
- [ ] Validate final head CI, keyboard, long names, collision/occlusion, 10k node benchmark, actual screenshots and mobile. Document measured evidence.
