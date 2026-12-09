# Canvas-first inspection roadmap

Status: 2026-12-09; contextual actions and semantic zoom approved for development. This extends [UI critique](UI_CRITIQUE_2026-12-09.md), [design direction](DESIGN.md) and [canvas UX](canvas-ux.md). No wholesale restyling.

## Interaction thesis

Zoom changes eligible information; selection prioritizes information and exposes actions; explicit focus isolates a subtree. Zoom alone must not alter scope, membership, collapsed state, placement or identity. Clicking still uses the established interruptible camera animation. Ordinary reading must not open a CRUD panel. Keep entity geometry and identity stable and use screen-space readable typography rather than indefinitely enlarged text.

One contextual toolbar for the selected entity, with Edit, Add, Focus and More where applicable. Use shared query-discovered actions and existing revisioned command path; do not make unsupported actions appear available. Native buttons, accessible names, keyboard and touch alternatives; one toolbar, not one DOM element per node. Toolbar stays screen-size constant, avoids node and label, rail and controls; hide when the selected node leaves view; maintain accessible fallback to actions through the existing header/editor. No automatic camera movement merely to fit a toolbar. Editor is explicitly opened, reusable and draft-safe; opening may minimally adjust the camera to preserve visible selection on narrow screens. Restore prior camera on close only if user has not navigated. No fake responsibilities or participant relationships.

## Sequence (each independently reviewable)

| Slice | Work | Evidence gate | Status |
|---|---|---|---|
| 1A.1 | Pure toolbar rectangle placement with anchor, measured toolbar, usable viewport, exclusions | Unit tests: above, edge, fallback, collision, offscreen | Merged in PR #12; CI passed |
| 1A.2 | Single DOM toolbar, selected entity action adapter, lifecycle on camera motion, resize, drag, layer changes; Companies first, then common atlas adapter | Browser checks for button actions, camera attachment, focus, 320/390 px | Companies adapter implemented; integration CI pending | 
| 1A.3 | Explicit editor; contextual Add/More disclosures and focus; remove automatic opening, preserve dirty drafts and revision errors | Existing CLI sync, editing, search, folder, branch and mobile tests migrated without removing assertions | Pending |
| 1B.1 | Semantic detail eligibility using screen-space radius, available area and density; stable position, selection separate | Unit tests for zoom thresholds, selection priority and stable scene | Pending |
| 1B.2 | Label packing with company landmarks first, bounded text and readable ellipsis; selected context prioritized, reserve actual rail/toolbar bounds | Crowded data, long names, narrow screens, keyboard alternatives | Pending |
| 1B.3 | Hysteresis and restrained reveal transitions; reduced motion; idle render unchanged | Boundary and interrupted-gesture tests; benchmarks | Pending |
| 1C.1 | Entity-specific identity/type/context; show existing child/work counts only where relevant; project/ticket status and assignment from actual model | Verify existing data and distinguish known/unknown; no invented roles | Pending |
| 1C.2 | Apply shared presentation/action rules across Companies, Projects, History, preserving atlas context; direct project actions | Cross-layer selection and revision tests; consistent click focus | Pending |
| 1D.1 | Actual professional responsibilities, explicit participation and journal with timestamp/local calendar context, privacy-safe persistence/export | Domain, CLI, adapter tests, real empty state distinct from examples | Pending |
| 1D.2 | Selected detail annotations and links to other layers without duplicate graphs or changing entity positions; semantic chronology | Label density, long text, no fictitious associations, elapsed time gaps | Pending |
| 2 | Rail exclusion, consistent breadcrumbs and scope/selection distinction; navigation history, search discoverability | Fit and picking, long current crumb, keyboard and return behavior | Pending |
| 3 | Undo manual placement, contextual hints, actionable feedback, draft recovery | Reversible placement, gesture cancellation, conflicts | Pending |
| 4 | Independent critique/audit/polish; screen reader, keyboard, 200% zoom, reduced motion, desktop/mobile, physical touch, 1k/10k performance | npm test, npm run benchmark, npm run benchmark:browser, real rendered screenshots; detector if available | Pending |

## Semantic information contract

Identity is the name, shape and editable color; meaning is role/type/purpose when real data exists; knowledge is short responsibility/context; related context links to projects and history. Companies expose business relationship, departments/teams expose child and work context, people expose real role/responsibility when modeled, projects expose objectives/status/participants when available, tickets expose actual status/assignee and meetings expose title/date/participants/summary when real. Prefer short unboxed annotations, avoid miniature forms or duplicate atlas layers. Missing data must never be invented. Long reading and editing remain explicit secondary surfaces. Defer exact thresholds until rendered experiments at representative densities.

## Phase 1A engineering plan

- [x] Define pure `placeContextToolbar(anchor,size,viewport,reserved=[])` in `src/presentation/context-toolbar-position.js`: all rectangles in CSS pixels, returns top-left or null. Eight-pixel gap, deterministic above/below/left/right, no overlap with selected anchor or reserved controls. Test in `test/context-toolbar.test.js`.
- [ ] Build one reusable DOM adapter using `src/presentation/dom.js`; measure on content/size change, not per frame. Use existing theme tokens in `src/styles.css`. Render only supported actions; derive add availability from `describeEntity`, retain current inspector for command execution. Hide visual toolbar when offscreen; provide explicit header fallback; never strand keyboard focus on a hidden control.
- [ ] Integrate with `src/main.js` drawing/selection callbacks and later `src/presentation/atlas-controller.js`. Compute projected anchor from current scene and camera, include label bounds; supply real rail/control/panel exclusions. Hide during drag and inactive/morph states as appropriate; no new render loop, layout rebuild or per-node DOM. Test actual anchor during camera animation, resize, layer switching, folder projection.
- [ ] Migrate `src/presentation/panels.js` and inspector/atlas selection paths to explicit opening. Reuse shared editor/forms; focus editor when requested, restore focus and retain draft guards. Keep previous actions reachable. Update `scripts/browser-benchmark.mjs` to explicitly open editing before form interactions, preserve all functional assertions; add checks that normal selection stays canvas-first. Verify desktop plus 320/390 phone widths.
- [ ] Verify all tests and benchmarks, render screenshots, run review and record actual evidence before merge.

## Evidence and limitations

Impeccable 4.13.1 Shape, Operate, Craft Floor and Superpowers planning/TDD guidance read from repository. Native launcher/subagent unavailable; no executable detector run. Isolated Node 22.16.0 placement tests ran against a missing module, then a null-returning stub (4 failures, 1 pass), then the implemented function (5/5 pass). Full repository checkout was blocked by network/DNS in the local execution environment; full suite, benchmarks, UI integration and rendered validation remain outstanding. This slice changes no visible UI and is not a finished contextual toolbar.

## Phase 1A.2 progress

The Companies view now has a single reusable DOM contextual toolbar: Edit and Add enter the existing inspector and focus the relevant field, Focus invokes the existing hierarchy navigation, More opens its action section. It appears after explicit entity selection; no toolbar on initial overview. It uses actual renderer selection/label bounds, viewport and rail/control/panel exclusions, constant CSS-pixel size, native accessible buttons, and 44px touch targets. It hides when the node leaves view, while branch dragging or when no placement fits; the existing header inspector is the fallback. No separate per-node DOM or independent animation loop. Read-only datasets expose navigation/details only. Legacy automatic inspector opening is deliberately retained in this slice to preserve the existing flows; 1A.3 will remove it and migrate tests. Projects/History adapter, action disclosures and semantic zoom are not yet implemented.

Verification: ten isolated Node 22.16.0 tests passed (six placement and four action discovery); tested files' Git blob hashes match the branch. Chromium regression assertions added for desktop action focus and constant size, and phone 320/390 bounds and touch target size. Full repository clone remains blocked by DNS locally; full suite, actual rendered screenshots and benchmark results are pending CI. No native launcher or independent subagent review executed in this session. Tests authored before implementation, but full RED run not verified.
