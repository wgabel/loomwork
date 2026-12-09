# Spatial layout policies and bounded PD relaxation — design proposal

Status: proposed experiment; no production solver replacement. 2026-12-09.
Normative product requirements: [REQUIREMENTS.md](../../../REQUIREMENTS.md), R01 context and predictability, R02 observable state transitions. Feature inventory and numerical defaults are not hard product requirements.

## Intent

The user wants to experiment with locally controlled, approximately uniform node spacing, damping and automatic sleep, while planning for horizontal, vertical and other spatial layouts. Uniformity is local to meaningful groups, not a goal of equal global density. Preserve context even during movement. The previous incremental-disclosure laboratory remains a control experiment.

## Current implementation evidence (main 0bd9a0d)

- `src/canvas/projections.js` already has a registry, but `isSpatialProjection` names only radial and cluster. Radial and cluster currently apply manual anchors differently. Folder is a native treegrid, not a physics layout.
- `src/application/workspace.js::layoutFor` and `src/infrastructure/layout-storage.js::layoutStorageKey` distinguish only cluster from everything else; registering a horizontal view alone would reuse radial pins.
- `src/canvas/layout.js` globally recomputes visible leaf-weighted sectors; `cluster-layout.js` recomputes enclosing territory radii. Neither provides local continuity by itself.
- `src/canvas/incremental-disclosure.js` has actual-circle collision detection, parent-relative rings, rigid groups and bounded translation search. It is lab-only, and its ring geometry is coupled to radial assumptions.
- `src/canvas/morph.js::ProjectionTransition`, `SceneMorph`, `src/canvas/viewport-runtime.js::FrameClock` and `CameraMotion` already own visual continuity and scheduling. Reuse these boundaries; no second RAF clock.
- `src/canvas/spatial.js::SpatialIndex` is a settled-point index. Mutating indexed positions without updating membership is invalid. Active motion needs a small moving subset plus immutable sleeping index (as in BranchDrag), not an implicit stale grid.

## Approaches considered

A. Keep incremental endpoint calculation and improve its animation with a PD response. Lowest regression risk; fixed feasible geometry before motion, but less organic collision propagation.
B. Live local PD forces alone. Natural movement, but opposing forces can settle with overlaps; tuning cannot prove alignment, pins or ordering. Reject as the sole solver.
C. Hybrid: layout policy defines preferred slots and allowed movement; local constraint relaxation computes or updates feasible positions, PD supplies continuous damped motion. Compare bounded live relaxation against A and existing endpoint/smoothstep baseline. Prefer C only if measurements and visual review show material benefit. The experiment is not a commitment to ship PD or a universal constraint library.

Prior art (reference, not installed dependencies):
- https://d3js.org/d3-force/simulation — damping, manual ticks, fixed nodes, cooling. Cooling alone does not establish feasibility.
- https://box2d.org/posts/2023/10/simulation-islands/ — sleeping and collision-triggered activation of connected islands; adapt only the useful mechanism, not a full rigid-body physics engine.
- https://doi.org/10.1016/j.jvcir.2007.01.005 — positional collision constraints, separate from forces.
- https://doi.org/10.1371/journal.pone.0197238 — incremental expansion preserving mental map.
- https://ialab.it.monash.edu/webcola/doc/classes/_adaptor_.layoutadaptor.html — directional separation constraints.
- https://eclipse.dev/elk/blog/posts/2025/25-08-21-layered.html — layered graph algorithms and edge-routing stages.

## Proposed separation of responsibilities

1. Shared projection/identity: current workspace, scene IDs, edges, metadata and visibility remain authoritative; layout has no domain mutation.
2. Layout policy: produce preferred positions for a sibling group, movement axes/weights and optional directional ordering constraints. Start with local radial policy and one layered policy parameterized by horizontal/vertical; do not rewrite cold Radial or Cluster projection yet. Different views may require different endpoint algorithms. An explicit layout switch is permitted to rearrange the graph but must morph continuously; ordinary disclosure is local.
3. Constraint relaxation: collision detection on actual world-space markers, fixed anchors, rigid groups, permitted translation directions; stable order, no long-range repulsion. Preserve parent-relative explicit pins; in the first experiment freeze groups with pins, report incompatible constraints. Policy alignment/ordering can be hard in layered modes; angular symmetry is soft in radial mode. No global optimum guarantee.
4. Motion: use a critically damped target response, without integral term. Keep current rendered positions and velocities by stable ID (or group ID), distinct from logical solver positions. Reuse existing SceneMorph entry/exit semantics, edge references, camera and ViewportRuntime frame clock. A and B/C must not write coordinates concurrently or double-interpolate. The existing smoothstep path stays available as comparison and fallback. An explicit motion strategy seam in the shared transition owner is justified only by the two actual modes; do not build a plugin framework.
5. Sleep: activate the minimum affected region. Fixed parent/ancestor path and unaffected branches stay exactly stationary. Local contacts can wake other groups if necessary; a branch never wakes just because it is connected to the root. Collapsing does not cause spring-back compaction unless user requests rearrangement. Refresh anchor positions only after accepting settled state, not per tick.

## Proposed experimental contracts

Pure ES module functions, dependency-free; do not generalize public production APIs before measurements.

- `preferredChildSlots({parent,ancestor,children,gap,mode}) -> [{id,x,y}]`. mode radial/horizontal/vertical. Input nodes have finite x/y and radius; slots keyed by stable IDs and ordered by hierarchy. Horizontal places children on +x, vertical on +y, cross-axis evenly spaced and centered. Same layered implementation with swapped axes. Radial uses incoming axis and equal radius with incoming slot reserved. Use minimum clearance and measured radii; no whole-subtree bounding disk.
- `createRelaxation(previous,target,{mode,gap,config}) -> session` (experimental). Session exposes `step(dt)`, `snapshot()`, `status` and `metrics`. State is isolated per operation; no timers, DOM, camera, renderer or persistence. Only current target IDs participate physically; visual exits remain renderer state. Inputs immutable. Stable deterministic pair order, coincident-center fallback based on order (not random). Output scene compatible with existing renderer. Only introduce this seam after tests demonstrate concrete need; share existing helpers from incremental-disclosure rather than duplicate collision/group code.
- Proposed status: running / settled / blocked / budget-exhausted. `settled` implies hard constraints within tolerance. `blocked` includes explicit pin/order conflict IDs; timeout is not convergence. If no feasible solution, retain/report last feasible state where possible, or leave overlap visible with conflict feedback; never snap to a hidden global fallback. Reduced motion computes bounded endpoint offscreen and commits according to accessibility policy.
- At integration, view-specific presentation state is keyed by dataset and registered spatial layout ID; preserve pin and camera separation. Use current registry, not a new global service. No storage/schema migration in lab stage; when adding real new layout, test that radial, cluster, horizontal and vertical preferences are independent and unknown IDs do not silently alias radial. Keep current data contract intact.

## Numerical experiment and scheduling

For a fixed target q, unit-mass PD acceleration a = omega²(q-p) - 2*zeta*omega*v. Start with omega=14 s^-1 and zeta=1; compare exact critically damped response versus semi-implicit fixed-step integration; use analytic response for fixed targets if simpler. For critical damping, e=p-q, c=v+omega*e, e_next=(e+c*dt)*exp(-omega*dt), v_next=(v-omega*c*dt)*exp(-omega*dt). This formula assumes fixed target during the step. Never snap physical coordinates to a moving target on interruption. Reuse rendered velocity only when meaningful (e.g. reversal may decelerate first); cap velocity/acceleration or choose explicit ease if overshoot defeats predictability.

For live relaxation, compute proposed positions and bounded separation/axis corrections each fixed tick; do not apply unbounded positional projection to rendered nodes as a jump. Existing branch offsets remain rigid in a translation group. Wake on spacing violation beyond tolerance. Constraints and attraction must not cause the entire hierarchy to wake. Separate actual collision correction from preferred slot forces; pin and directional constraints are explicit, not very stiff springs. Advance simulation on the one existing frame clock at dt=1/60 s, at most 4 catch-up steps per animation frame and no unbounded backlog after suspension. No simulation on pan/zoom, idle or hidden surface. Render continuous interpolated positions if display refresh differs; deterministic solver independent of frame rate. Active subset + stationary spatial index; benchmark before changing data structures or adding workers.

Initial test parameters (not normative): clearance 16 world units; overlap/axis hard residual <= 0.1 units; movement <=0.02 world units/step and speed <=1 world unit/s for 12 consecutive steps; also require low soft-residual change (not necessarily exact target equality). Require no new contacts or wake-ups in dwell window. Use measured screen-space residual to avoid visible final snap at max supported zoom; never use zoom to decide physical coordinates. Start with 120-tick / 2s simulated budget plus frame CPU budget, report nonconvergence honestly. Check first-frame feedback, 300–500 ms typical motion expectation (not a mandate), median/p95 settle duration and long-tail. No continuing solver ticks after terminal status. Existing smoothstep remains comparison; if live PD is worse, do not ship it.

## Acceptance and non-goals

R01/R02 take priority over compactness. Explicit layout switch may move all relevant nodes; no automatic global rotation. Free-space expansion: exactly zero existing node displacement at every sample; collision: only actual contact-driven groups may move, internal offsets preserved. No new overlaps at feasible settled endpoint, report infeasible pins. Intermediate entry overlap with its parent during reveal is intentional; record other transient overlap, edge crossings and maximum frame displacement. Never teleport through constraints at first/last frame. Collapse keeps surviving geometry. New actions retarget last painted frame; compare samples immediately before/after interruption at 30%,70%, five quick toggles. Reduced-motion mode has same semantic final intent with no spatial travel. Pin/drag/reset follow established direct-manipulation and transition contract. No motion during idle, camera operations, or unrelated updates. Same controller for radial/horizontal/vertical but allow different layout policies and hard constraints; no physics for folder or calendar time axis. Preserve existing domain, camera, renderer and controls.

No new runtime dependencies, general graph editor, arbitrary compound constraints, edge routing rewrite, persistence redesign or production view replacement in the experiment. No claim that layout quality follows from a successful numerical convergence test.

## Verification and release gate

Use the lab to compare identical fixtures and initial positions: free, collision, pinned, dense, nested, wide siblings, opposing pins, coincident centers, chains, disconnected roots, 1k/10k distant and dense visible datasets; vary incoming orientation and layout axis. Include actual production-shaped demo data as well as controlled fixtures. Record moved count, RMS/max displacement, active group count, edge-length variation, order/rank violations, max/total overlap, crossings, solver ticks/CPU, time to sleep, p95 frame interval and CPU, peak per-frame displacement and end discontinuity. Report device/browser/DPR/count and compare same normal/reduced motion input sequence. Capture first/middle/last/settled frames, interruption and reversals; physical Android playtest is separate from Chromium touch emulation. Test numerical invariants with TDD before implementation; run full npm test, architecture check, Node benchmark, build and browser benchmark; no production adoption without explicit visual validation. Do not waive failed checks. Independent reviewer unavailable in this GitHub-only environment; perform an inline design review and disclose the evidence gap.
