# Node behaviour rebuild — accepted force prototype

## Direction (2026-12-11)

The user accepted the original force-directed interactive prototype with explicit individual world pins. Rewrite only node behaviour, not the application. Do not copy the failed rigid subtree, exclusive island or preferred-position experiments into this replacement.

- Each visible node is a separate body. Springs follow containment edges; every free body responds to repulsion and contact corrections.
- Dragging directly translates the selected marker and visible descendants reachable through an entirely unpinned path. A pinned node blocks inherited drag translation for its entire subtree; its unpinned descendants remain dynamic and independently draggable. Unpinning restores drag propagation. Dragging does not implicitly pin any marker.
- Only a deliberately pinned node or the currently directly dragged node has zero mobility. Pins are exact world coordinates, survive hiding/reopening, and are not inherited. No default pins.
- Expansion never waits for a feasibility check. New free nodes begin eight world units from the live parent and move under the same solver.
- Prototype coefficients: spring .025, rest 150 at depth 1 / 96 otherwise, repulsion min(5,7200/(d²+600)) + penetration*.16, 14 spacing, .83 damping, component cap 12, three contact passes at .8 correction. Descendant drag damps velocity by .3. 60 Hz with maximum three ticks/50 ms admitted per frame.
- No rigid branches, anchor attraction, island reservations, shape stabilization or configurable solver modes in this first experiment.

## First vertical slice

`NodePhysics` is independent of DOM, rendering and old movement code. `ForceStructure` adapts actual workspace and radial projection data into the existing scene contract. `src/node-physics-lab/` uses the real renderer, camera, picking, interaction and frame scheduler. Tests cover generated pin invariants, drag propagation, force response, expansion, fixed-step stalls and workspace integration. The laboratory has a single behaviour, no strategy selector.

## Pin boundary regression (2026-12-11)

When a root is dragged, a pinned child X and its three children must not receive the root pointer delta. Only X is physically fixed: its children still respond to springs, repulsion and collisions, including contact with the dragged root. Test direct translation separately from the subsequent physics step. This explicitly supersedes the earlier propagation-through-pins behavior.

## Production integration (2026-12-11)

The user confirmed the pin boundary laboratory behavior and requested production integration. Both radial and cluster Structure views now use the same `ForceStructure` adapter and `NodePhysics` engine as the new lab. Folder, atlas, renderer, camera, inspector, domain and application commands remain unchanged. The production composition root no longer uses `StructureScenes`, `BranchDrag` or territory feasibility gates for movement. Old solver modules remain available to older automated experiments while their consumers are audited; they are not alternative production behavior modes.

Explicit pins are stored as absolute world points in per-dataset/per-view v2 layout preferences. Old v1 placement records are not imported (they mixed implicit drag pins and explicit pins). Dragging does not write preferences. Right-click or the existing inspector placement action toggles a pin. Pins survive collapse, reopen, reload and projection changes; a pinned ancestor blocks inherited drag while its free descendants still collide.

Direct manipulation uses live fixed physics steps. On release and discrete disclosure/reset, a bounded physics endpoint is calculated and animated using the existing shared projection morph; this preserves animated entry/exit and the idle-frame contract. Radial and cluster retain their own cold seeds and live state. Folder transitions remain the existing morph. No exclusive islands or fixed subtree geometry are introduced.

For >256 visible nodes, the same spring/contact algorithm uses grid-local repulsion (384 world units per axis), and new nodes seed from cold offsets rather than stacking on one point. Small graphs retain the accepted all-pairs coefficients. Precomputed settling uses 60 ticks for small, eight for medium, one for >1000 nodes. This is a deliberate scalability compromise; exact far-field forces and large-graph responsiveness have not yet been benchmarked. Large graphs may require further tuning, and production disclosure currently animates a calculated endpoint rather than running the full live solver through the reveal.

## Verification

The previous pin-boundary PR reproduced three regressions and passed all eight engine cases in a JS isolate. This integration adds tests for explicit world-pin persistence, projection scope, drag propagation and the large-scene path. Full repository CI and Chromium verification remain required; do not treat code inspection as a passing browser test. The old laboratory and its historical tests have not been removed in this cutover.

## Legacy experiment retirement (2026-12-11)

PR #96 merged at `f528e5114947c674b704c7fd3cf0b9e5d3c3f267`. PR CI 48819903799, main CI 48825762470 and Pages deployment 48825762436 succeeded. The architecture graph still showed island and relaxation modules reachable via the unused transition strategy dispatch. This follow-up removes those strategy branches and the retired island, rigid disclosure and relaxation implementations, their obsolete fixtures and tests. The old laboratory URL redirects to the approved physics laboratory. Keep the shared projection morph, endpoint timing, static cold projection layouts, renderer and application interfaces; they are not competing physics solvers.

Replace the old solver comparison benchmark with production ForceStructure preparation, single-tick and scene timings at small, 1k and 10k scale. Replace the old experiment browser suite with desktop and touch checks of the public lab's explicit pin boundary, free descendant movement, hide/reopen pin retention and unpin. All other production browser regressions remain. The lab tests isolate inherited pointer translation under reduced motion; the existing physics tests cover live collision response. No tuning to accepted force coefficients. Verify new CI before claiming the cleanup is complete.
