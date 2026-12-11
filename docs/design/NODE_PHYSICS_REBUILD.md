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

## Migration gate

This PR does not yet switch production or delete old movement code. Verify browser interaction and user approval of the new lab first. Next: integrate the same engine into production Structure, explicitly persist world pins rather than drag-created pins, handle projection switches and membership edits without losing live geometry, implement continuous contextual exit/reversal through shared transition machinery, and measure frame cost on representative large visible sets. The exact all-pairs prototype is quadratic; do not activate it for 10k visible bodies without profiling and a behaviour-preserving scaling strategy. Preserve application data, inspector, folder/atlas views, keyboard and touch interactions. Remove superseded node-behaviour modules and their obsolete tests only after checking all consumers. Do not restore rejected behaviours as fallbacks or hidden modes.

## Verification

The six standalone engine checks were executed directly in a JavaScript isolate before committing; the full Node test suite, benchmark, browser checks and rendered behaviour still require CI/local verification. The new lab is a review candidate, not an already deployed replacement. Current limitations include immediate visual removal on collapse, per-tick scene/index construction, no persisted lab pins, and lack of measured large-graph performance. Reduced motion uses bounded settling on actions. Do not claim R02 or production parity until those gaps are addressed.
