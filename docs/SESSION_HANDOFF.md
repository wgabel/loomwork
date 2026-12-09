# Session handoff

Updated: 2026-12-09.

## Current baseline

PR #11 (manual radial company layout) merged; PR CI run 48183473848 passed. Runtime baseline at commit 3a2c7eb34654e662bbc12352a850dbd1fe122bae. Check latest main CI and Pages deployment before claiming live status. Product context is in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

## Latest work

Repository agent tooling: installed the upstream Find Skills, full Superpowers skill library, and Impeccable skill package under .agents/skills; pinned sources, added PRODUCT.md and DESIGN.md context, documented activation in [AGENT_SKILLS.md](AGENT_SKILLS.md). Upstream Superpowers and Impeccable payloads match all 149 source blob hashes and file modes. No runtime application edits. Claude-Mem host activation, native hooks and actual execution are unverified; configure only on the intended host with user choices.

## UI review update

The user opted not to use Claude-Mem; do not install or activate it. Repository handoff remains the portable memory mechanism. Impeccable-guided review completed using actual CI desktop/mobile screenshots and source; see [UI critique](design/UI_CRITIQUE_2026-12-09.md). Provisional score 24/40, detector/subagents unavailable. Main CI 48183890367 and Pages 48183890339 passed. Priority is read-first inspector, mobile peek, overview labels and rail exclusion; no runtime changes made.

## Next action

Read the latest user request. If continuing product development, validate current company placement and prioritize professional contact details and the actual meeting journal, as described in PROJECT_CONTEXT.md. Read the relevant Superpowers skill before a nontrivial change and Impeccable before UI changes.

## Updating this file

Keep this concise and current. Record latest relevant PR/commit, changed behavior, evidence, remaining blockers and next action. Use durable product docs for long-lived decisions. Never include sensitive client content, raw session transcripts, credentials or private personal information.

## Canvas-first refinement

The user approved contextual node actions and requested semantic zoom refinement and implementation. See [Canvas-first inspection roadmap](design/CANVAS_FIRST_ROADMAP.md). First slice on `ui/canvas-first-toolbar-foundation` implements pure toolbar positioning with isolated Node tests (5/5 passing). It is not yet wired to the UI. Next: single selected-entity DOM toolbar and company camera integration, followed by explicit editor migration and browser regressions. Local full checkout blocked by DNS; full CI/rendered review remain required. Do not mark the visual feature complete.

## Contextual node toolbar (phase 1A.2)

PR #12 merged; PR CI run 48191613363 passed. Follow-up branch `ui/contextual-node-toolbar` adds one Companies contextual toolbar with Edit/Add/Focus/More, shared Inspector actions, selected renderer bounds and narrow-screen placement fallback. Ten isolated Node tests passed with matching Git blob hashes. Full Chromium regressions and benchmarks pending CI; local git clone blocked by DNS. Automatic inspector opening remains unchanged by design for this slice. Next: verify CI, migrate Companies to explicit editor (including dirty drafts/focus and mobile), then adapt Projects/History and implement semantic labels. See the [canvas-first roadmap](design/CANVAS_FIRST_ROADMAP.md).

## Explicit editor lifecycle (phase 1A.3)

PR #13 merged at c63852735f78c752a2215813599b48373ca9d04d; PR CI run 48193354575 succeeded. Follow-up branch `ui/explicit-entity-editor` removes selection-driven inspector opening in all layers; compact navigation reveals canvas, explicit editor stays open until dismissal, phone editor docks below the map (55% cap), and hidden company drafts guard layer changes. Browser regression tests updated; current branch not yet browser-verified, CI pending. Next verify CI and rendered screenshots, then refine contextual Add/More disclosures, shared toolbar in Projects/History, and semantic zoom. Do not claim off-center selection visibility or physical-device checks before testing.

## Semantic zoom (phase 1B.1)

PR #14 merged at 2fe1c521fd7c83bdff3b6433f8199b46d60ff71a; PR CI run 48245459874 succeeded. Branch `ui/semantic-zoom-labels` implements radial identity/context/deeper detail, fixed 14/12px fonts, identity-first label packing, true parent names, ellipsis and full selected label anchor. Seven exact-blob isolated tests RED 0/7 then GREEN 7/7; existing collision and 10,513-node label assertions passed in isolation. Full local checkout DNS blocked; projection tests, full CI, Chromium text assertions and screenshots pending. Next verify CI, then rail/node collision exclusions, detail hysteresis, other atlas layers and remaining explicit editor improvements. See [canvas-first roadmap](design/CANVAS_FIRST_ROADMAP.md).

## Collision-aware label placement (phase 1B.2)

PR #15 CI run 48247076710 succeeded; it remained open at start. Stacked branch `ui/semantic-label-placement` targets `ui/semantic-zoom-labels`. Adds marker/rail/shell exclusions, deterministic four-position labels, priority for selected/company names, and a single-pass contextual overlay resolver with dependent-row suppression. Final isolated Node suite 24/24 passed on exact blobs; initial placement tests RED 7 failed/1 passed, overlay tests RED 2 failed then GREEN. Full checkout DNS blocked again, Chromium desktop/320/390 exclusion assertions added, CI pending. No new layout or camera logic. Next verify merge order (PR #15 first), CI and screenshots, then 1B.3 hysteresis and reveal transitions. See [canvas-first roadmap](design/CANVAS_FIRST_ROADMAP.md) for limitations.


## Stable semantic zoom (phase 1B.3)

PR #15 reached main; PR #16 was merged into the earlier semantic-zoom feature branch rather than main. The new `ui/stable-semantic-zoom` branch carries both the collision-aware placement changes and 1B.3 to a main-targeted PR. Adds per-frame label motion state, natural eligibility hysteresis (context 16/14 px, deep detail 28/25 px), stable previous placement, 120 ms detail-only reveal, immediate hard-exclusion removal and reduced-motion behavior. Existing frame scheduler stops after reveal settles; reset on layer/dataset changes. Seven new tests; 31/31 combined cases passed in a V8 harness executing committed source with synchronous assertions. Full Node/Chromium CI, actual screenshots and frame timing remain pending. Next verify merge to main and CI, then cross-layer semantic presentation/remaining editor refinements per roadmap. Do not equate feature-branch merges with deployment.


## Project semantic labels (phase 1C.1)

PR #17 merged directly to main (55c476edd26744e2b805b5b912a00f2920d27dfd); CI run 48250450694 succeeded. Branch `ui/project-semantic-labels` extends the shared semantic engine to Projects: progress and owner, ticket status/blocked and assignee, actual marker and shell exclusions, same typography, hysteresis, reveal and existing frame clock. Shared label painter/DOM exclusion utility and readable status vocabulary avoid parallel implementations. Seven targeted project tests passed after failing against the baseline (one fixture camera center corrected); 31 existing semantic/placement/motion/toolbar cases also passed in isolated V8 harness with synchronous assertions. Full Node/Chromium CI and rendered review pending; browser check and screenshot checkpoint added. History rendering unchanged. Next verify merge and CI, then cross-layer contextual actions and remaining entity-specific information. Use only actual domain data.


## Native folder table and unified atlas interaction

User explicitly approved a non-pannable, vertically scrollable table with density instead of zoom, preserved node morph and independent viewport state. Also requested unifying Companies, Projects and History behavior/code. PR #18 merged to main (3d7fa7aa4402d7b609df1d6696265efd40e1183c), CI 48251755050 succeeded. Branch `ui/native-folder-shared-viewport` implements virtualized native treegrid, existing selection/expansion/commands, radial camera restore and scroll retention, fixed header/footer, common frame/viewport runtime and zoom-control binding, History click-to-focus, one ContextToolbar reparented to active surface or docked in folder footer. Work Color and More, History More; unsupported operations not offered. 19 targeted cases passed in isolated V8 harness, full Node/browser CI and rendered review pending. Browser regressions include 10,513-node morph and bounded row count, native wheel/keyboard/density, state restoration, cross-layer toolbar and History focus. Next check PR CI and actual screenshots before further direct work edits, common search/controller refinements and real journal/responsibilities. No dependencies or new domain fields.


### PR #19 CI correction

Run 48255756587: test job (npm test, benchmark, Pages build, syntax) passed; browser job failed at History selection with `TypeError: anchor is not a function`. Root cause: `drawAtlas`'s History loop declared a timeline coordinate named `anchor`, shadowing the newly added selected toolbar anchor setter. Renamed both to `timelinePoint` and `setSelectedAnchor`. Added `test/history-renderer.test.js` exercising actual History rendering for selected meeting, decision and note, plus unselected state. Isolated V8 regression harness reproduced exact exception in two tests (one passed); all three passed with the correction. Full Chromium verification of corrected head still required. Existing browser assertions retained. No feature or timeout changes.


## Pin marker refinement

The previous three-segment marker could resemble a 7. Use a muted, symmetric outline pushpin with a separate needle, drawn in fixed CSS pixels. `pinMarkerBounds` is the common visibility and bounds contract for the radial renderer and collision packing; selected toolbar anchors also include the icon. Only strict `pinned === true` placements at a readable marker radius receive the icon; folder mode and automatically positioned branch descendants do not. Existing stored placements are preserved. Tests: 17 targeted pin, label-placement and manual-layout cases passed in an isolated V8 harness. No reproduction of every node being pinned was found in the deterministic projection; actual user screenshot/browser state not available. Full CI and rendered review pending.


## Generic Structure and POC compatibility removal

Branch `model/generic-hierarchy` replaces fixed Companies/department/team/person types with generic Structure nodes. User explicitly approved no backwards compatibility. Strict record schema id/name/parentId/color?, no kind or organizationType/rootRole. First root is default navigation anchor; additional roots have identical record schema. Iterative validation, traversal, structural radii/labels, generic add and searchable move candidates, all nodes may own/receive work. No migration; browser workspace key, placement prefix and default server data path changed to start fresh; old storage left untouched. Existing root boundary/link policy preserved. CLI has no type flags. Nine direct domain checks in isolated V8 harness passed (deep hierarchy, cycles, second root, assignment, discovery, typed record/command rejection, 10,513 untyped records and multi-root work/link fixture). Combined test retrieval exceeded connector call limit; full npm test, benchmark and Chromium results must be verified via PR CI. No claim of completed browser verification.


## Database persistence

PR #21 merged, CI 48271011761 succeeded. Branch `storage/database-adapters` implements actual SQLite (Node built-in, >=22.13.0) for local API/CLI, IndexedDB for Pages, shared workspace-state and normalized row mapping/diff. Both read consistent snapshots and apply a command/expected revision in one transaction; only changed rows are written. Local path .loomwork/workspace.sqlite, browser DB loomwork-structure; fresh seeds, old JSON/localStorage workspace untouched, canvas placement preferences stay in localStorage. Pages excludes server-only SQLite module. No runtime deps. Five shared mapping/validation/unavailable-IDB cases passed in isolated V8 harness; Node 22.16.0 built-in SQLite confirmed present locally, but exact repository SQLite tests/API restart and real IndexedDB concurrency/reopen tests require full CI. Added those tests and kept browser benchmark assertions. No cloud synchronization, no migration, no export/import, no journal changes. Next verify actual test/browser CI, address failures, then design portable backups/export/import.

## Architecture and maintainability audit (2026-12-09)
Read [the architecture audit and incremental refactoring roadmap](ARCHITECTURE_MAINTAINABILITY_AUDIT_2026-12-09.md) before further refactoring. Reviewed baseline c65a45f (PR #22); generic Structure and dual storage already implemented. Main CI 48274521641 and Pages 48274521707 succeeded. Repository-wide static inventory and targeted review; no local test/benchmark, independent subagent or exhaustive dead-code proof. No application changes. Next: R0 baseline/characterization, then R1 shared snapshot contracts and R2 editor lifecycle; preserve UI behavior, use existing abstractions and verify each small PR. The proposed roadmap is not implementation authorization.

## Maintainability R0 — baseline and characterization
PR #23 merged; main c65a45f successor 58bb95a8d2e3dec32b1c38a6b2787c8b1032a6a8 CI 48275890060: 108/108 Node tests, model benchmarks, build, syntax and Chromium passed. See [R0 baseline](MAINTAINABILITY_R0_BASELINE_2026-12-09.md) for precise timings and screenshot artifact. Branch `test/r0-characterization-baseline` adds browser characterization of project draft cancellation, rejected/pending color saves and stale snapshot delivery after dataset switch. No runtime changes. New tests require PR CI; local git checkout blocked by DNS. Next verify CI, close remaining R0 dependency/race/visual gaps, then R1; no refactoring before evidence.


## Maintainability R0 — revision ordering follow-up
PR #24 merged at 97cbc4b; PR CI 48276550345 green, 108/108 tests and Chromium characterization passed. Branch `test/r0-snapshot-ordering` adds actual browser/API scenarios for stale refresh after a local save and out-of-order server refreshes, reusing existing fixtures and runner. See R0 baseline document for evidence and outstanding checks. Source inspection identified an unconditional refreshShared catch status update at main.js:353: stale rejected GET can affect the newly selected demo status; reproduce red and fix separately before extracting shared synchronization. No runtime changes in this slice. Fresh PR CI, AST-aware reachability and visual review remain outstanding.


## Maintainability R1 prerequisite — obsolete refresh failure
PR #25 merged, CI 48279322709 green (108/108 and browser). Reviewed 17 actual desktop/mobile screenshots from artifact 16271600729; visual baseline recorded in R0 document. PR #26 test-only RED e9e218f failed exactly as expected in CI 48280486498: stale rejected refresh sets demo connection status to 'Workspace storage unavailable'. Minimal GREEN candidate 5513523 adds dataset-generation guard to refreshShared catch, keeping active error reporting unchanged. Final CI required. Next verify green, then narrow snapshot acceptance refactoring (R1); full AST-aware reachability remains outstanding, do not delete code based on inventory alone.


## Maintainability R1a — shared workspace snapshot acceptance
PR #26 merged at dcc04b0; CI 48280800673 verified red-to-green (108/108 + Chromium). PR #27 branch `refactor/r1-workspace-snapshot` follows [R1a plan](superpowers/plans/2026-12-09-r1a-workspace-snapshot.md). RED 75beb28, CI 48281522376 job 148225073107: 108 original tests passed, five new contract tests failed on absent API. Implementation 0ddaea0 adds hydrateWorkspace/WorkspaceSync in existing workspace-state.js; a7493d3 integrates main load/save/refresh, keeping UI and transport policies unchanged. Full green CI required; no fresh local run. Next verify all checks, then R1b command/snapshot JSDoc contracts. AST-aware reachability analysis remains outstanding; no dead-code removals.


## Maintainability R1b — explicit command/snapshot contracts
PR #27 merged at b5615f3; CI 48281775110 succeeded (113/113 Node tests and Chromium). Branch `refactor/r1-command-contracts` adds JSDoc for 12 discriminated command variants, domain records/status, normalized and hydration snapshots, async WorkspaceClient, synchronous SQLite methods and storage mapping. [R1b plan](superpowers/plans/2026-12-09-r1b-command-contracts.md). All nine JS changes were checked for identical executable text after removing block comments/blank lines; no runtime changes or dependencies. Existing runtime validation remains authoritative; no static typecheck claim, CLI parser narrowing/enforcement deferred to R5. Verify this PR's full CI; then R2 editor lifecycle with existing browser characterization, avoiding duplicate UI controls and preserving behavior. AST-aware reachability still outstanding.


## Maintainability R2a — shared editor session
PR #28 merged at 445b3d8; CI 48283584860 succeeded. PR #29 branch `refactor/r2-editor-session`, [R2a plan](superpowers/plans/2026-12-09-r2a-editor-session.md). Test-first commit 388f005: CI 48284256455 test job 148234591274 passed 113 existing tests and failed to import the not-yet-created session module (RED at module resolution, not six individual assertion failures). Implementation 7abcfd6, 034360d, abea02c extracts draft/save lifecycle and integrates existing Structure and Project editors; existing work-section and colorEditor reused. Preserves prior disabled states and scopes pending completion to view/operation; no UI markup, CSS or dependencies changed. Final CI and visual comparison required. Next R2b review actual status routing/edge-case parity; do not broaden into a UI redesign. Full AST-aware reachability remains outstanding.

## Maintainability R2b — editor save confirmation
PR #29 merged at d84097c; CI 48284637092 passed 119/119 Node tests and Chromium. Downloaded all 17 matching screenshots from artifact 16272414067 and compared to R0 artifact 16271600729: 16 pixel-identical, only desktop-overview differs slightly (mean absolute channel difference 0.021/255). Contact sheet reviewed; no layout regression apparent. Not a physical-device test.
PR #30 branch `fix/r2-editor-status`: existing Project color-save scenario extended with assertions for visible confirmation and no success announcement in hidden Structure inspector. RED 4086a07 / CI 48285254535 job 148238072759: browser failed intended assertion (expected 'Changes saved', actual empty); Node job succeeded. Root cause: main.executeCommand announced only to Structure after both panels rerendered. GREEN candidate 6890c23 + 4b5cd76 routes success to active Project inspector and retains same-view callback after rerender. No new UI controls, CSS or dependencies. Verify final head CI before merging. Next R3 query consolidation after R2 evidence: reuse work-query facts, domain move eligibility, bounded link search. AST-aware reachability remains outstanding.


## Maintainability R3a — shared work query facts
PR #30 merged at b11ee6c; CI 48285534493 succeeded. PR #31 branch `refactor/r3-work-query`, [R3a plan](superpowers/plans/2026-12-09-r3a-work-query.md). RED 608d8f0 / CI 48286582005 test job 148242809797: 119 existing tests passed; both new parity tests failed on absent shared query exports. GREEN candidate e27d7c5, 06b36db, a4da3e5 consolidates progress, full paths and item detail facts in existing work-query.js. Canvas keeps lightweight short labels and geometry unchanged. No new runtime module or dependencies. Verify final head CI, then R3b authoritative efficient move eligibility and bounded link search. AST-aware reachability remains outstanding.


## Maintainability R3b — authoritative move eligibility
PR #31 merged at 908f267; CI 48286774901 succeeded (121 Node tests and Chromium). PR #32 branch `refactor/r3-move-eligibility`, [R3b plan](superpowers/plans/2026-12-09-r3b-move-eligibility.md). RED 6182e80 / CI 48287530355 test job 148246099492: 122 passed (including independent ancestor-reference parity), 2 failed as intended (path traversal and inspector not calling domain rule). GREEN candidate 0a9b0b3, cee1de3 replaces existing traversal with iterative DFS intervals and reuses canMoveTo in inspector discovery. No new module or schema/UI changes. Verify final head CI, including benchmark construction costs. Next R3c bounded collaboration-link search, preserving existing relationship rules. AST-aware reachability remains outstanding.


## Maintainability R3c — bounded collaboration discovery
PR #32 merged at 709508c; CI 48287722703 succeeded. PR #33 branch `refactor/r3-bounded-link-search`, [R3c plan](superpowers/plans/2026-12-09-r3c-bounded-link-search.md). RED 1e185fb / CI 48288478831 test job 148249367347: all 124 existing tests passed; two new tests failed on unbounded initial choices and missing shared domain link rule. GREEN candidate 06b58bc, 86b9dc8, c1f6ed5, bf4052d: indexed canLinkTo shares endpoint validation with constructor, parent/link bounded choice loop and native search/select controls reused. Existing small SQLite-backed browser link scenario and separate 10,515-node editable fixture using intercepted transport and actual executeWorkspace command boundary. The latter is not a large SQLite persistence test. Verify final head CI and browser screenshots before merge. Next R4 canvas lifecycle unification; AST-aware reachability remains outstanding. Local checkout and native Impeccable launcher unavailable.


## Maintainability R4a — shared canvas foundation
PR #33 merged at e4bec7c; CI 48288758373 green: 126/126 Node tests, Chromium including 10,515-node editable fixture, Node benchmark/build/syntax. Screenshot artifact 16275486236 available (not yet inspected in this session). PR #34 branch `refactor/r4-canvas-foundation`, [R4a plan](superpowers/plans/2026-12-09-r4a-canvas-foundation.md). RED 56e1a8d / CI 48289340270 test job 148252373370: 126 existing tests passed, both new contracts failed on absent shared exports. GREEN candidate 04d13b0, c28b43b, 99ed220, 7d84318, 32ecf77 reuses existing viewport-runtime and camera-motion for backing-store normalization and pose interpolation. Existing cameras, renderers, projection semantics, native folder, gestures, frame schedulers, fit and resize policies preserved. Avoid redundant backing-store resets. Verify final head CI and actual screenshots before merge. Next R4b shared scene/index and picking, then R4c frame ownership/observers. Local checkout, native Impeccable launcher and full AST-aware reachability remain outstanding.


## Maintainability R4b — shared scene/index ownership
PR #34 merged at 7c33b74; CI 48289546232 green, 128/128 Node tests and Chromium, Node benchmark/build/syntax. PR #35 branch `refactor/r4-scene-index`, [R4b plan](superpowers/plans/2026-12-09-r4b-scene-index.md). RED 10889c4 / CI 48290121171 job 148255078146: 128 existing tests passed and 2 new tests failed on absent scene installation. GREEN candidate c34969a, 44f8041, d54ced2 extends ViewportRuntime scene/index pair, replaces separate ownership in AtlasMap and main.js, preserves borrowed morph/drag indexes and explicit settled-grid rebuilds. Tests exercise actual SceneMorph and BranchDrag, independent viewports, pan/zoom and reset. Final CI and screenshot review required. Next R4c unify radial hit algorithm with explicit per-layer eligibility and tolerance; R4d frame/observer lifecycle. Local execution, native Impeccable launcher and full AST-aware reachability remain outstanding.


## Maintainability R4c — shared picking
PR #35 merged at 17865aa; CI 48290349028 green, 130/130 Node tests and Chromium, Node benchmark/build/syntax. PR #36 branch `refactor/r4-shared-picking`, [R4c plan](superpowers/plans/2026-12-09-r4c-shared-picking.md). RED fc6b0c0 / CI 48290824162 job 148257527890: 130 existing tests passed and 2 new tests failed on absent shared viewport picking. GREEN candidate f3d93a2, 347cb7f, 8c21744, 1a74052, 7344aa0 consolidates nearest circular hit query and uses ViewportRuntime.pick across Structure, Projects and History. Preserve tolerances, opacity policy, tie ordering, moving indexes and folder-row branch. Selection/navigation policies remain separate. Verify final head CI and actual screenshots before merge. Next R4d frame scheduling/invalidation/observer lifecycle, then R4e composition simplification. Local execution, native Impeccable launcher and full AST-aware reachability remain outstanding.


## Maintainability R4d1 — shared frame ownership
PR #36 merged at 399dcfb; CI 48291072544 green, 132/132 Node tests and Chromium, Node benchmark/build/syntax. PR #37 branch `refactor/r4-frame-lifecycle`, [R4d1 plan](superpowers/plans/2026-12-09-r4d1-frame-lifecycle.md). RED 7d352d3 / CI 48292200457 job 148262289118: 132 existing tests passed and 2 new tests failed on absent shared viewport scheduling. GREEN candidate 37c2cd1, 3b5097f, 9c5e236 extends ViewportRuntime with optional FrameClock ownership, replaces adapter-owned clocks and routes Structure projection frames through the same scheduler as ordinary redraw. Tests cover coalescing, idle, cancellation and independent clocks; no direct RAF calls remain in main.js. Preserve metrics and existing camera/label/folder policies. Verify final head CI, visual artifacts, and benchmark timings; real-browser idle-frame instrumentation and observer consolidation remain R4d2. Next R4e composition simplification. Local execution, native Impeccable launcher and full AST-aware reachability remain outstanding.


## Maintainability R4d2 — shared viewport observation
PR #37 merged at 490c4f4; CI 48292411461 green, 134/134 Node tests and Chromium, Node benchmark/build/syntax. PR #38 branch `refactor/r4-viewport-observers`, [R4d2 plan](superpowers/plans/2026-12-09-r4d2-viewport-observers.md). RED f9a7c9e / CI 48295158314 job 148272506922: 134 existing tests passed and the new observer contract failed on absent shared binding. GREEN candidate 763aa14, 10df1a5, 2d83717 consolidates resize, reduced motion, panel and transition observation in existing dom.js, retaining per-layer invalidation policy. Browser benchmark now counts actual Canvas2D fillRect calls over 12 animation-frame intervals after 40 settling frames for each active layer (not a system CPU measurement). Verify final head CI, idle counts and screenshots before merge. Next R4e composition simplification; full AST-aware reachability remains outstanding. Local execution and native Impeccable launcher unavailable.


## Maintainability R4e1 — projection transition lifecycle
PR #38 merged at dc9b85f; CI 48295382241 green, 135/135 Node tests and Chromium, Node benchmark/build/syntax. Browser job 148273292642 reported idle Canvas2D fillRect counts 0,0,0 with each of Structure, Projects and History active (12-frame sample after 40 settling frames, not total system CPU). Screenshot artifact 16278918998 remains to inspect. PR #39 branch `refactor/r4-projection-transition`, [R4e1 plan](superpowers/plans/2026-12-09-r4e1-projection-transition.md). RED dbf9f00 / CI 48295964559 job 148275307636: 135 existing tests passed and 2 new tests failed on absent projection transition lifecycle. GREEN candidate ad2a2d7, 58be9bc moves timing, geometry, camera release and measurement state into ProjectionTransition in existing morph.js. main.js still owns UI/folder policy and transition event; the existing ViewportRuntime clock schedules frames. Tests cover interruption, camera release, reduced motion and settled metrics. Verify final head CI and screenshot artifacts before merge. Next R4e2 isolate dataset/session orchestration from the composition root. Full AST-aware reachability, local checkout, native Impeccable launcher remain outstanding.


## Maintainability R4e2 — workspace session orchestration
PR #39 merged at ba07dd6; CI 48296251262 green, 137/137 Node tests and Chromium, Node benchmark/build/syntax. Browser job 148276315281 again recorded idle fillRect counts 0,0,0 for each active layer. PR #40 branch `refactor/r4-workspace-session`, [R4e2 plan](superpowers/plans/2026-12-09-r4e2-workspace-session.md). RED d5c6aee / CI 48296909828 job 148278660746: 137 existing tests passed and four new tests failed on absent WorkspaceSession. GREEN candidate 7d6ed34, 71baf89, 1cac4eb extracts session coordination into existing workspace.js, reuses WorkspaceSync and Workspace, keeps UI and persistence wiring in main. Manual review corrected overbroad replacement of two import paths and reset-layout copy before final verification. Tests cover deferred initialization, fallback, command selection/conflict, refresh guards, stale success/error and obsolete command success. Verify final head CI and visual artifacts. R4 complete after green; next R5 static boundary/reachability inventory and test organization. Local execution, native Impeccable launcher and exhaustive AST-based reachability remain outstanding.


## Maintainability R5a — static architecture enforcement
PR #40 merged at c41f9f9; CI 48297267394 green, 141/141 Node tests and Chromium, Node benchmark/build/syntax. Browser job 148279877149 again reports idle fillRect counts 0,0,0 for all active layers. R4 implemented and verified by CI; visual artifact comparison remains outstanding. PR #41 branch `refactor/r5-architecture-check`, [R5a plan](superpowers/plans/2026-12-09-r5a-architecture-check.md). RED 7075a86 / CI 48297996019 job 148282392874: 141 existing tests passed and three new tests failed on absent architecture checker. GREEN candidate ffa72dc, 422279d, 64e675e uses Node's ESM parser (verified SourceTextModule dependencySpecifiers locally with Node 22.16, no checkout); adds npm check:architecture and CI gate, fixture tests, AGENTS reuse/boundary policy. No runtime app code or dependency changes. Verify final head CI and retrieve actual JSON graph for inventory; static graph alone cannot establish unused symbols. Next R5b AST-aware symbol inventory and test organization, R5c CLI/type contracts. No local full repository checkout; native Impeccable launcher unavailable.
