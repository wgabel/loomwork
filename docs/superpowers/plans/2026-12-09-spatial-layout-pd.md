# Spatial layout policy and PD laboratory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development where available or superpowers:executing-plans. Implement task-by-task. Use TDD and verification-before-completion; RED must be observed before GREEN. Do not report browser results without actual evidence.

**Goal:** Compare endpoint and bounded locally controlled motion strategies in the existing layout lab while proving the same motion and constraint code can support radial, horizontal and vertical layout policies.

**Architecture:** Separate policy-generated slots, geometry constraints and display motion. Preserve shared scene/identity and existing viewport scheduling; no production layout replacement in this plan.

**Tech Stack:** Existing ES modules, Node 22, Canvas2D, Playwright CI, no new dependencies.

**Spec:** [Design proposal](../specs/2026-12-09-spatial-layout-pd-design.md). Read root REQUIREMENTS.md first.

## Global constraints

- R01 context and R02 observable continuous transitions govern all paths.
- Use existing spatial index, projection, motion and camera boundaries; no per-frame domain mutation or second RAF clock.
- Preserve immutable input scenes, stable IDs, deterministic iteration, parent-relative pins and rigid branch geometry.
- No global reflow on local expansion; no solver ticks after terminal state; pan/zoom never wakes solver.
- Layout choice and solver choice are independent in lab.
- Keep production Radial/Cluster unchanged until separate reviewed integration.

## Review focus

1. Interrupt during movement, including before next RAF; preserve painted frame and last intent (Task 3).
2. Infeasible pins, zero separation vectors and opposite directional constraints; finite output, explicit conflict, bounded termination (Task 2).
3. Returning to sleeping state while spring targets remain unsatisfied or a neighboring group wakes; do not mistake stationary overlap for convergence (Task 2).
4. High refresh rate, CPU stalls, skipped frames, background tab and reduced motion; fixed steps, discard backlog, bound actual painted displacement and no ghost travel (Task 3).
5. Existing layout registry and storage aliases would mix future view preferences; preserve per-view context and test in separate integration (Task 5).

## Execution order and specialist review

See the updated spec's specialist skill review. Use native Node tests and deterministic generators; do not install fast-check without approval. Implement Task 1, then Task 3a (bounded timing and endpoint PD), then Task 2 and the rest of Task 3. No new UI controls until the underlying algorithms have headless contracts. The first PR covers Task 1 only: separate placement rules from radial collision search, keep production layouts and lab UI unchanged. The directional policy is a reusable local building block, not a fully constraint-checked directional projection. Each subsequent PR should independently pass regression tests.

## Task 1 — Prove layout policy boundary with two actual policy families

**Files:** create `src/canvas/child-slots.js`, `test/child-slots.test.js`; modify `src/canvas/incremental-disclosure.js` only to share local radial slot generation after equivalence test. Use generated fixtures in the test module, not new production fixture types.

**Interface:** `preferredChildSlots({parent,ancestor,children,gap=16,mode='radial'})` returns ordered `{id,x,y}[]` finite world coordinates; empty children returns []; unknown mode throws. Existing pin obstacle adjustments remain in solver, not policy. Internal shared `childSlotPlan({parent,ancestor,children,gap,mode})` returns `{distance,rays:[{id,origin:{x,y},direction:{x,y}}]}` with one common forward distance and ray per child. Radial rays originate at parent, directional ray origins include centered cross-axis offsets. `preferredChildSlots` maps rays to points; existing radial solver consumes the same rays and distance, then increases distance to avoid fixed obstacles. The policy does not move pins or resolve collisions.

- [ ] RED: use hand-checked radial triple, horizontal mixed radii, vertical axis swap, empty input and unknown mode. Generate 256 reproducible valid groups with varied count 1–64, radius 0–40, gap 0–32, translated parent and incoming orientations. Assert pairwise circle clearance with independent distances, fixed order, equal radial distances, centered directional envelope, mirror/axis-swap and translation equivariance, no mutations. Check coincident parent/ancestor and zero gap explicitly. Keep pre-change incremental disclosure behavior via existing tests; compare expected literal radial positions. No exact floating equality except unchanged input/IDs.
- [ ] Run `node --test test/child-slots.test.js` and observe RED.
- [ ] Implement simple local slot policy; extract shared radial direction/spacing helpers only where behavior-equivalent. No class hierarchy. Add parity test of original incremental-disclosure baseline.
- [ ] Run focused tests plus `node --test test/incremental-disclosure.test.js`; baseline stays green. Commit.

## Task 3a — Bounded timing and endpoint response (execute before Task 2)

Implementation slice `feat/bounded-pd-motion`: pure BoundedMotionClock and EndpointPD, optional ProjectionTransition strategy, lab motion selector and post-stall rendered-position regression. Endpoint PD evaluates the exact scalar step response on bounded admitted continuous time (no Euler integration); clock fixed ticks are available for the later live solver. One scalar progress preserves rigid translations. Reset timing on visibility changes, rebase on painted geometry with zero initial velocity when interrupted, cap travel using current/target camera scale. Do not equate time quanta with collision solver iterations. CPU refusal discards unexecuted whole ticks, not the fractional remainder. Camera-only animation and production smoothstep behavior remain unchanged; full live relaxation and directional lab layouts are next-stage work. Ruling: add the two-mode lab selector in this slice to exercise the real renderer, rather than delaying browser evidence until the live solver exists. The bounded clock is not yet a running live simulation. The 12 CSS px/frame and 0.25 CSS px final thresholds remain experimental.

Create `src/canvas/bounded-motion-clock.js` and `test/bounded-motion-clock.test.js`. Define a clock with `advance(nowMs,step,canContinue=()=>true)` returning `{steps,alpha,discardedMs}`, `reset()` and monotonic bounded visual elapsed time for scalar endpoint motion; first advance initializes timestamp, 1/60s fixed steps, at most 2 per call, drop excess whole steps, retain fractional remainder, stop on budget refusal. Reject nonfinite/backward times without changing accepted timestamp. Tests use literal timestamp sequences and seeded combinations, no scheduler or DOM. Then use shared SceneMorph scalar progression for endpoint PD in lab only, test zero first jump, cap painted progress using maximum node travel, retain coherent rigid offsets, stop on visual tolerance; add browser stall tests before adoption. Keep the existing smoothstep baseline for comparison. No live collision integration in this slice.

## Task 2 — Bounded headless local relaxation experiment

Implementation ledger (PR #61):
- Extract common geometry into `src/canvas/disclosure-geometry.js` (rigid groups, slot rays, fixed-obstacle intervals, marker translations, scene edge/bounds reconstruction); the radial endpoint solver reuses it without changing its placement policy.
- `createRelaxation` in `src/canvas/local-relaxation.js` seeds new ranks at logical preferred positions, respects fixed obstacles and treats those ranks as fixed in this first experiment. Existing branches move under local PD contact response with fixed 60 Hz ticks, max 120 units/s and 2400 units/s², 120 ticks and bounded candidate checks. The stationary seed grid never contains mutable points; wake-up excludes old entries and queries a small moving index. A complete final clearance check certifies settling; pre-existing incompatible overlap is reported, not globally repaired.
- Ruling: resolve new-rank versus existing-branch contacts first; entering marker positions are logical seed geometry, not rendered state. Task 3 must reveal new markers from their parent continuously and drive actual intermediate existing branch geometry with a bounded clock, not snap to these seeds. Directional preferred ranks are supported here, not full global directional constraints or routed edges. Do not claim a complete directional view.
- Observed first RED in CI 48398825488 (missing module and architecture dependency gate). First implementation CI 48399173086: 206/207 passed; collision chain failed to converge in 120 ticks. Ruling: prioritize downstream contact waves (wake depth) instead of equal bidirectional correction between upstream/downstream groups; this improves local propagation without increasing budget/tolerance. Follow-up CI 48399431426 passed chain but free fixture did not exceed a one-candidate budget; changed that budget test to a dense fixture to exercise actual excess work. A wave remains active as an island until terminal state. Conflicting directions may still exhaust budget; no global optimization or continuous collision detection is claimed.
- Added deterministic generated cases and benchmark comparison to existing `npm run benchmark`. Report actual results from final CI. Full local checkout unavailable due to DNS; no local full-suite or visual verification claim. No new dependencies, no UI or production integration.

**Files:** create `src/canvas/local-relaxation.js`, `test/local-relaxation.test.js`. Reuse shared geometry/group helpers from Task 1 and incremental solver where concrete overlap exists. Add moving-subset queries only if tests/benchmarks justify.

**Interface:** `createRelaxation(previous,target,{mode,gap=16,config={}})` returns session with `step(dt)`, `snapshot()`, `status`, `metrics`; `step(1/60)` only advances active state. Status running/settled/blocked/budget-exhausted; snapshot returns independent scene geometry with stable IDs and valid edge endpoints. Start config omega 14, zeta 1, stableSteps 12, maxSteps 120; validate finite input/config. Test endpoint and live variants separately, not two drivers of the same coordinates.

- [ ] RED tests: unobstructed expansion leaves all existing nodes exact at each tick; actual collision activates only the contacted rigid group; distance/angle order for new group in each policy; pin coordinates exact, conflicting fixed nodes explicitly reported; zero-distance case finite/deterministic; repeat same input gives same snapshot; collapse preserves survivors; chains may propagate wake but distant groups never move; terminal session step changes no counters/geometry. Include dense and nested cases, 1k/10k distant fixtures and wider stressed graph. Verify hard residual and status before claiming converged.
- [ ] Run focused tests; verify RED.
- [ ] Implement bounded local contacts and target attraction/constraint projection, fixed steps, explicit hard constraints, deterministic pair handling, group translation, dwell plus budget termination. Keep endpoint baseline callable.
- [ ] Run focused suite; compare measured residual, displacement and CPU against existing incremental solver, report any dense/ordering failures; do not weaken thresholds to hide defects. Commit.

## Task 3 — Shared motion and lab comparison (including stall resilience)

Implementation ledger (PR #62): live driver in `src/canvas/live-disclosure-motion.js`, optional `ProjectionTransition` strategy and shared `SceneMorph.sampleLive`, three strategy and three child layout choices in lab. Rebase logical surviving nodes on painted positions; exclude visual exits from physics; do not make a new frame scheduler. Fixed ticks are bracketed by immutable logical snapshots, interpolated during rendering. New ranks reveal from contextual anchors separately while the existing branches track live positions directly. Bound actual per-paint changes by one coherent progress cap (12 CSS px, proportional to admitted fractional frame time); wait until the logical result and display converge within the terminal tolerance. Reduced motion drains the bounded solver and paints once. Strategy selection applies to next action; layout selection resets the fixture via existing transition. Track initial solve CPU separately from update/draw p95, ticks, discarded time, active groups and residual. Ruling: full-scene snapshots at executed ticks are acceptable for this experimental implementation only; measure large active scenes before production and optimize moving subset only if evidence warrants. Collision response uses preferred logical reveal slots rather than physical moving newly revealed markers, so temporary visual overlap is possible; no CCD or full directional tree-wide ordering is claimed. In-flight reversal may encounter pre-existing overlaps among surviving branches and report blocked rather than silently globally repairing. Camera-only stall behavior remains out of scope. Baseline smoothstep remains comparison, not guaranteed stall safe.

**Files:** modify `src/canvas/morph.js`, `src/layout-lab/lab.js`, `src/layout-lab/index.html`, `src/layout-lab/lab.css`; tests `test/morph.test.js`, `test/camera-motion.test.js`, `scripts/browser-benchmark.mjs`.

**Interfaces:** retain ProjectionTransition.start/advance/cancel/releaseCamera; add only an optional internal motion strategy for the two real modes, default unchanged. Endpoint PD strategy uses the same scene morph/identity buffers and retargeted state; if live mode supplies positions, bypass positional interpolation for those coordinates, preserve radius/opacity transitions, and do not install a second animation loop. The one viewport frame clock owns continuation. Existing camera behavior unaffected.

- [ ] RED: analytic PD response from rest converges without overshoot at zeta=1, initial pose exact, zero-distance, finite dt, terminal last frame difference subpixel; retarget at 30% and 70% retains last rendered coordinates, coherent velocity if used, five toggles final intent; no tick after sleep; reduced motion uses bounded final geometry, no travel; equivalent executed fixed-step sequences produce same logical state; fake-clock sequences 120/60/30/10 Hz, 100/250/500 ms, 2s/30s stalls, repeated stalls, invalid/backward/duplicate timestamps, hidden/resume and retarget after stall; assert h=1/60 s, max 2 steps per paint, fractional remainder only, excess time discarded, no delayed catch-up, bounded finite velocity/acceleration and correction, exact pins and rigid offsets, maximum automatic marker travel <=12 CSS px/paint at fixed camera and final snap <=0.25 CSS px (provisional test defaults); direct pan/pinch neither advances layout independently nor wakes it. Keep current morph reference tests green.
- [ ] Run tests and observe RED.
- [ ] Implement only necessary strategy seam; use existing transition/viewport owner. Add lab Layout (Radial/Horizontal/Vertical) and Solver (existing endpoint + smoothstep, endpoint + PD, live local PD) controls; reset identical seed geometry across solver comparisons; change control via existing transitions. Use one shared bounded visual/simulation clock and CPU budget; distinguish logical and visual settling; never repay discarded time or catch up via wall-clock interpolation; cap coherent group movement rather than clipping nodes independently. Display active count, state, settle time, displacement, conflicts, CPU, frames, discarded time and max steps/paint. No debug controls in production.
- [ ] Browser tests in normal and reduced motion, desktop and touch: capture actual intermediate positions, rapid reversal, direction switches, camera state and idle frame/tick count. Inject controlled 100/500/2000 ms main-thread stalls during normal-motion expansion and reversal in all three modes; record pre-stall and first resumed paint as well as final paint; verify bounded continuation, no teleport, unchanged unrelated nodes and no catch-up spike. Run focused tests, existing browser suite; capture first/middle/settled frames and record actual evidence. Commit.

## Task 4 — Comparative evidence and release decision

**Decision recorded:** [PD_LAYOUT_EXPERIMENT_RESULTS.md](../../design/PD_LAYOUT_EXPERIMENT_RESULTS.md). User preferred both PD variants equally and asked to finish; choose incremental endpoints + endpoint PD, leave live PD experimental. Remaining comprehensive comparative measurements are not claimed complete; release scope is existing Structure spatial views.

**Files:** create `docs/design/PD_LAYOUT_EXPERIMENT_RESULTS.md`; add dedicated headless comparison script only if existing benchmark cannot express comparison.

- [ ] Run `npm test`, `npm run check:architecture`, `npm run benchmark`, `npm run build:pages`, `npm run benchmark:browser`; use CI actual results and artifacts, distinguish visual inspection from tests.
- [ ] Compare all three variants on identical fixtures incl. actual production-shaped demo, 1k/10k and dense contact neighborhoods. Report median/p95 solve/frame time, active nodes, displacement, overlaps, order violations, transient path, idle ticks, admitted/discarded time, maximum steps/paint, maximum frame displacement and visual-settle duration; record device and DPR. Log timeouts/conflicts. Evaluate against baseline and R01/R02, not just endpoint accuracy.
- [ ] Review filmstrips at normal and reduced motion, first/last boundary, interruptions; request physical Android test before production rollout. If no evidence, state unverified. If endpoint PD yields the same visual quality for lower complexity, prefer it over live simulation. Record decision and stop. Commit docs.

## Task 5 — Production integration (PR #63)

User explicitly approved completing the update. Implement StructureScenes for workspace/view logical histories, incremental local reveal and local pin reconciliation. Retain cold layouts for explicit bulk/reset and incompatible topology; no new production directional projections yet. Use shared endpoint PD on ordinary spatial interactions and bounded time for bulk/view morphs and Structure camera-only movement. See decision record and current CI for exact limitations and evidence.

Use existing projection registry to distinguish spatial policies vs Folder; do not introduce a plugin framework. Replace hard-coded view checks in `src/canvas/projections.js`, `src/application/workspace.js`, `src/infrastructure/layout-storage.js`, `src/main.js` only when adding actual new views. Scope scene history, camera pose and pin preferences by dataset/view; keep parent-relative semantics, prune on reparent, avoid aliasing unknown views. Test independent storage, context selection, viewport restoration, real expand/collapse, drag correction and layout transitions across radial/cluster and horizontal/vertical. Audit current refresh behavior (unchanged snapshots must not relayout). Select the winning strategy from Task 4. Do not integrate into History time axis or Folder treegrid merely for consistency.

## Skill review

Brainstorming: compare meaningful alternatives, isolate experiment, record decision not taken. Writing-plans: file/interface ownership, independently testable slices, no speculative framework. TDD: verify RED then GREEN. Loomwork-motion: single clock, retarget, 30/70% and five toggles, reduced motion. Impeccable: require normal/reduced filmstrip evidence, focal clarity, first/last continuity, no visual claim without actual frames. Native skill launcher/subagent review not available through GitHub-only tools; inline review only. No package installation authorized or needed.
