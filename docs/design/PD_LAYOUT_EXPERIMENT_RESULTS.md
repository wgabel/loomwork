# Spatial layout experiment — release decision

Decision, 2026-12-09: user manually compared the laboratory strategies, preferred both damped PD variants over Smoothstep, and reported endpoint and live PD equally good. User then explicitly requested applying the good parts and finishing the update. This is qualitative user feedback, not a measured physical-device filmstrip or a complete visual audit. No device/browser was supplied.

**Choose incremental constraint-based endpoints + critically damped scalar endpoint motion for ordinary Structure interactions.** Live relaxation offers no demonstrated perceptual advantage for the additional state, CPU and convergence complexity. Retain the three-mode lab as a reference, not a production feature flag or a live physics dependency for normal Structure interactions.

## Evidence

Headless Node runner, CI [48407976536](https://github.com/wgabel/loomwork/actions/runs/48407976536), commit f3c5c58. Median CPU milliseconds include preparation and all executed solver ticks (not animation wall time). Endpoint Smoothstep and endpoint PD share the same incremental placement solver.

| Fixture | Incremental CPU ms | Live CPU ms | Live ticks | Incremental residual (world units) | Live residual |
| --- | ---: | ---: | ---: | ---: | ---: |
| Free | 0.07 | 0.09 | 0 | 0 | 0 |
| Collision | 0.10 | 0.91 | 57 | 0 | 0.0702 |
| Dense | 0.15 | 1.15 | 57 | 0 | 0.0805 |
| Chain | 0.12 | 0.76 | 71 | 0 | 0.0705 |
| 10,000 distant | 20.37 | 29.37 | 0 | 0 | 0 |

All these controlled live fixtures settled. The incremental collision and dense fixtures move respectively two and five existing nodes, equal to live; chain moves two vs three (live wakes the downstream group). Endpoint displacement max 38 units vs live ~37.93 units. Neither method guarantees optimality or collision-free paths. Dense fixtures in the laboratory are not a full production-shaped dense visual validation.

CI on main after PR #62 [48403647710](https://github.com/wgabel/loomwork/actions/runs/48403647710) passed the full lab/browser suite, including 500ms stalls in both PD modes, rapid live reversals, reduced motion and desktop/touch emulation. Production integration PR #63 first commit passed 221 tests and the prior browser suite [48407310996](https://github.com/wgabel/loomwork/actions/runs/48407310996); the follow-up with bounded camera/bulk timing passed 223 tests, architecture, benchmark and build in 48407976536. Consult the current PR head CI for the final new production rendered-frame regression. No local full checkout, independent reviewer, manual filmstrip inspection, or physical-device performance claim. Full active 10k live-simulation comparison and edge/label crossing metrics are not collected; given the user's explicit decision to finish the experiment, these remain evidence gaps, not completed tasks.

## Production integration

- Existing Radial and Cluster cold layouts remain distinct overview policies. Per-workspace/per-view logical scene history retains surviving geometry for ordinary disclosure, focus, collapse, metadata updates and view returns; new children use the shared radial local policy and only directly obstructing movable branches translate. Pin-containing branches and ancestor path remain fixed. Folder remains native treegrid.
- Existing pin preferences remain independent per view/dataset; targeted placement reconciles parent-relative anchor/self offsets on the logical scene; reset branch uses cold relative offsets only for that branch. Pointer previews are isolated from cached endpoints. Cache is in-memory, not persisted as domain data; a reload uses cold layout with saved pins.
- Explicit Expand all, Reset all, incompatible visible topology/radius changes, added roots, and returning from Folder after more than 32 newly disclosed parent groups use cold geometry to avoid unbounded incremental bulk work. Ordinary local disclosure currently builds a cold template for metadata/pin offsets and then reuses incremental geometry; optimize template construction only with measured need. No production horizontal/vertical modes are added.
- Ordinary spatial changes use endpoint PD and actual displayed-state retargeting. 12 CSS px per frame cap for automatic node center motion at fixed camera; bounded admitted time and 0.25px terminal tolerance. Large explicit bulk/view changes use time-bounded Smoothstep (not raw wall-clock), so they do not have the same per-marker displacement cap; different coordinate systems can make a universal cap impractically slow. Structure camera-only focus/fit shares the bounded clock. User-directed zoom/pan stays direct. Hidden-tab reset and dynamic reduced motion supported.
- Unresolved marker clearance is surfaced rather than silently globally rotating the graph. Preexisting overlaps, label/edge crossings, canceled drag restoration, native Folder row transitions and Projects/History transitions remain separate limitations/audit scope. No universal R02 compliance claim. Actual physical-device validation of the finished production update remains useful after deployment.

No runtime dependency added, no storage migration. The existing lab remains available for future policy experiments.


PR #64 extends the selected incremental solver with exclusive local sibling territories and atomic blocked-disclosure handling; see [Sibling territories](SIBLING_TERRITORIES.md). The live experiment remains the historical marker-only comparison.
