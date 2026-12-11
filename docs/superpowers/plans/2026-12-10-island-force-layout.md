# Island-level force layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development or superpowers:executing-plans. Work task-by-task with TDD and verification-before-completion.

**Goal:** Reserve exclusive sibling territories before disclosure and move neighboring territories with fluid, interruptible force-like motion inspired by FalkorDB Canvas.

**Architecture:** Keep local child-slot policy separate from global island collision and rendering. Islands are collision bodies; their attached members inherit translation. Spatial membership is not logical containment. Reuse the existing projection transition, bounded motion clock and viewport scheduler.

**Tech stack:** Existing ES modules, Node 22, Canvas2D, native Node tests. Evaluate D3 Force (https://d3js.org/d3-force) against the existing dependency-free PD solver; obtain explicit approval before adding a runtime dependency per AGENTS.md. Do not copy FalkorDB implementation.

**Spec:** This document records the user's approved 2026-12-10 direction and supersedes the individual-marker collision approach for the new experimental motion strategy, not the existing production behavior until verified. Read REQUIREMENTS.md, AGENTS.md and the prior spatial-layout PD plan.

## Global constraints

- R01/R02: continuous visible transitions, recognizable landmarks, last intent wins, reduced motion, no jumps.
- Calculate child positions using existing radial/horizontal/vertical policies and actual marker extents, label footprint where visible, and padding. Reserve the complete target envelope before reveal, not a count-only estimate.
- Global contact calculation uses island bodies only, including singleton and detached micro-islands. No per-child global collision iteration. Local layout still guarantees member clearance.
- A child explicitly pinned outside its home island is a fixed micro-island; logical parent and stable ID are unchanged. A pin inside the home island must retain its position; do not make an entire unrelated family immovable by accident. Existing parent-relative pin storage needs an explicit compatibility decision: spatial obstacle must not drift during automatic correction.
- Nested groups require single ownership of each displayed marker; a parent may own a child island while acting as its contextual anchor. Distinguish legitimate ancestor context from foreign territory penetration; never translate a member twice. Do not treat the whole tree as one enormous enclosing disk.
- No global reflow, unnecessary recentering or idle drift. Wake only contacts and their necessary propagation neighbors. Keep expanding anchor preferred; fixed pins do not move. Report infeasible constraints explicitly.
- Keep existing renderer and single RAF. Fixed 60 Hz simulation, bounded catch-up, interpolate painted state and respect existing screen-space displacement cap; discard stalled time.
- D3 forceCollide is soft, not a guarantee of separation. Hard clearance and reveal gating are required; do not reveal a child into an occupied foreign territory even during interpolation. Target reservations may temporarily intersect while moving existing bodies apart, but painted members must not penetrate another occupied territory. Resolve impossible pin cases or retain previous presentation with an explicit conflict.
- No new UI or dependencies before headless contracts. Use native tests and reproducible generated cases, no fast-check installation.

## Current implementation evidence

- src/canvas/child-slots.js already owns radial and directional preferred slots.
- src/canvas/sibling-territories.js computes conservative disks for parents and direct children; currently includes pinned children and does not provide independent detached bodies.
- src/canvas/incremental-disclosure.js performs endpoint correction with markers and territories.
- src/canvas/local-relaxation.js and live-disclosure-motion.js implement bounded contact-driven PD with per-marker contacts. Reuse timing/transition interfaces rather than add another scheduler.
- src/layout-lab/lab.js already supports endpoint and live PD comparison. Production Structure remains unchanged until a separate reviewed integration.

## Review focus

1. A pin outside its family should not inflate the family envelope; inside pins, multiple pins, nested pinned expansion and unpinning must be explicit.
2. Multiple nested disclosures and rapid reversal must not double-translate anchors, lose stable IDs or teleport.
3. Full intended reservation can overlap a pinned obstacle: no movement of fixed pins, no foreign reveal; bounded failure and fallback.
4. Force convergence is not proof of clearance, especially between rendered ticks; assert intermediate painted geometry.
5. High frame rate and frame stalls, touch, reduced motion, idle scheduling, distant landmarks and 1k/10k node scenes.

## Task 1 — Reusable reservation geometry (first slice)

- [ ] Add native tests for enclosing actual member disks, deterministic translation, padding, empty members, detached pins and invalid geometry.
- [ ] Extract an enclosing disk helper in sibling-territories.js and reuse it for existing sibling territories without changing default behavior. Expose a pure reservation helper for a parent plus locally positioned members with explicitly detached pinned IDs; exclude detached members from the family envelope and return fixed micro-islands. Use marker radius or supplied conservative footprint radius, including labels when measured.
- [ ] Confirm focused RED/GREEN; run npm test, npm run check:architecture and npm run benchmark on actual checkout. Do not claim full verification without evidence.

## Task 2 — Exclusive spatial ownership and body registry

- [ ] Design a pure registry based on scene edges, displayed poses, local slot plans and explicit spatial pin state; document stable body IDs, member ownership, anchor relationships and conflict policy.
- [ ] Prove every visible marker has exactly one translation owner, all attached member geometry is enclosed, detached pins remain independent and logical ancestry unchanged. Generate trees with uneven depths and pinned nodes, compare against independent geometric oracle.
- [ ] Handle collapse, nested expansion, pinned-root growth, unpin, drag and reversal. Update geometry only on intent, not pan/zoom. Keep old production projection intact.

## Task 3 — Contact-driven island dynamics

- [ ] Add a pure fixed-step island solver adjacent to local-relaxation.js, reusing helpers where practical. Inputs are body disks, full target reservations, fixed flags, preferred positions and velocities; outputs immutable body poses, convergence and conflicts.
- [ ] Wake expanding reservation contacts; propagate only when necessary. Use damped velocity-based response, bounded speed/acceleration, stable ordering and deterministic coincident-center fallback. Preserve velocity on retarget when IDs survive; stop only when residual and speed are low. Fixed/fixed conflicts and work budget exhaustion are explicit.
- [ ] Add tests for two bodies, chain propagation, fixed pin, coincident centers, distant landmarks, rigid offsets, finite values, budget termination, determinism and clearance; compare D3-like feel in lab before deciding on dependency.

## Task 4 — Continuous reveal and hard constraints

- [ ] Wire solver through live-disclosure-motion.js and existing ProjectionTransition. Start from painted state; reserve before reveal, release space only when exits clear it. Gate child travel by actual free space. Validate swept paths or safe staged transitions, including interpolated positions. Never jump to a solved endpoint.
- [ ] Test 30%/70% reversal, five rapid toggles, layout changes, 1s stalls, background tab, pointer release and reduced motion. Check actual intermediate rendered positions and ownership invariants; no second RAF.

## Task 5 — Laboratory and motion comparison

- [ ] Add experimental island strategy alongside existing smoothstep, endpoint PD and live PD in layout lab. Reuse fixtures; extend with detached pins, nested islands, chained neighbors and label-heavy cases. Add optional territory overlay, residual/contact counts, fixed bodies, frame/update metrics and damping controls using existing controls.
- [ ] Compare fluidity to FalkorDB, tune one parameter at a time; user playtest. Measure sleep, frame p95, CPU p95, post-stall displacement, mouse/touch and 1k/10k cases. Record device and viewport; CI is not physical mobile evidence.

## Task 6 — Production integration after laboratory acceptance

- [ ] Integrate with shared Structure scene/projection path without replacing renderer or domain. Respect Radial/Cluster policies, manual pins, headless application commands, stable IDs, accessibility and reduced motion.
- [ ] Verify actual browser intermediate states and no regressions in selection, zoom, focus, layout mode and persistence.
- [ ] Run npm test, npm run check:architecture, npm run benchmark and browser checks; report actual results, open a small PR per slice, update SESSION_HANDOFF.md. Never merge with failing CI.

## Skills

Repository writing-plans, using-superpowers, test-driven-development, verification-before-completion, node-link-and-diagram-layout, physics-tuning (fixed step/CCD), property-based-testing and Loomwork motion/design. Native execution and visual verification must be reported separately from source review.

## Implementation checkpoint — exclusive ownership registry

PR #78 merged; GitHub Actions run 48665805310 completed successfully. The reservation geometry and its native tests are now on main.

This branch adds `src/canvas/island-registry.js` with `buildIslandRegistry(scene,{padding,detachedIds})` and `translateIslandScene(scene,registry,displacements)`. A visible root, expanded marker or explicitly detached pinned marker owns its own body; remaining direct children attach to their parent's body. Nested family anchors are references (`parentBodyId`), not duplicate movable members. This is a conservative, deterministic partition of the visible scene, not a recursive envelope. Every marker has exactly one owner; an attached pin fixes its own body, and a detached pin fixes its separate body even when it expands. Translation copies node geometry, updates anchors and edges through existing helpers, and rejects movement of fixed bodies. No changes to logical parent IDs, renderer or production scene behavior.

Seven new focused registry tests cover nested ownership, pin detachment/growth/unpin, fixed-body movement, invalid input, 128 generated trees, collapse/re-expansion and multiple visible roots. All 11 reservation/registry tests passed in an isolated V8 harness against the actual fetched branch modules. This is not a full native Node suite, red/green execution or a browser check. Full CI is required before merge.

Remaining Task 2 work: the placement integration must determine and preserve detachedIds from a pin's actual drop relative to its precomputed home reservation, and reconcile parent-relative pin storage with world-fixed automatic motion. The pure registry does not infer detachment, eliminate pre-existing overlaps, plan slots or implement reveal. Expanded bodies can have overlapping ancestor envelopes; the next solver must specify which contextual contacts are legitimate and never exempt unrelated territory. A large root family containing distant members is a pathological case to test, not permission to move all roots.

Next slice: fixed-step island-only contact dynamics (Task 3), including chain propagation, fixed conflicts, deterministic coincident centers, bounded velocity and rest. Use the existing clock and renderer only when the laboratory integration is ready. This feature-specific checkpoint replaces a shared SESSION_HANDOFF.md append for this slice to avoid conflicts with parallel notes work.

## Implementation checkpoint — fixed-step contact dynamics

PR #82 merged with CI run 48671145632 successful. This slice adds `src/canvas/island-dynamics.js`, a headless fixed-step solver over full target reservation disks. API: `createIslandDynamics(bodies,{seedIds,preferredIds,gap,config})` returns `status`, `step(1/60)` and immutable `snapshot()` (body centers/velocities, contact checks, ticks, residual and conflicts). Fixed bodies never translate; preferred anchor mobility is 0.15 relative to normal bodies and yields when required by fixed obstacles. Initial supplied velocities are capped and retained for retargeting. The solver uses deterministic contact normals, acceleration-limited damped motion, contact-graph wake propagation, a separation cushion, idle sleep, and explicit step/contact budget failures. Defaults: stiffness 196, damping 16, max speed 240 world units/s, acceleration 3600 units/s², 12 stable steps, 600 total steps, two million candidate checks. These are experimental starting values, not final motion feel.

Existing SpatialIndex is reused: immutable stationary seeds plus an active-body index. Initial and terminal complete clearance audits; intermediate contact queries only involve active bodies. Unrelated initial overlaps block rather than trigger global reflow. All disks currently collide; no implicit exemptions for ancestors or detached pins. Future scene integration must define legitimate contextual contacts and validate local geometry without weakening foreign-island clearance. Reservations can intersect during the solve; do NOT expose entering child geometry based on an unsettled reservation. A settled result certifies disk separation within numerical tolerance, not swept/interpolated painted geometry. Hard reveal gating, anchor-relative pin compatibility, nested ownership policy and automatic detachment detection still need integration.

Verification: 10 focused native-test definitions passed in an isolated V8 harness using actual branch source (including 128 deterministic generated contacts). The 10,002-body sparse regression failed with the original sweep broadphase (budget-exhausted), then passed after indexed local contact changes. Observed: 45 fixed ticks, 47 candidate checks, 2 woken bodies, zero residual and zero terminal velocity; all 10,000 distant centers unchanged. This measures solver work, not browser FPS or a timing benchmark. The full native Node suite, architecture check, benchmark and visual tests require CI. No native red/green claim for the other nine tests.

Next: prepare a reservation-driven disclosure adapter from the existing child-slot policy and registry; resolve nested family overlap/anchor cases, map solver poses to rigid member translations, connect to the existing bounded clock and projection transition; ensure collision-safe reveal and exit through interrupted painted geometry. Introduce experimental lab selector only after these contracts are tested. Do not change production motion until lab acceptance. No D3 dependency or new frame scheduler introduced.

## Implementation checkpoint — disclosure reservation adapter

PR #83 merged with successful CI run 48677850512. This slice adds `src/canvas/island-disclosure.js` with `createIslandDisclosure(previous,target,{mode,gap,padding,detachedIds,config})`. It retains displayed survivor positions, generates entering ranks through the existing child-slot/placement policy, reserves measured footprint disks and uses the existing registry and fixed-step island solver. Detached pinned children are excluded from local slot constraints; their independent fixed reservations participate in global contact resolution. Entering pin templates must supply intended world coordinates. Reparenting and new visible roots are not supported by this disclosure-only adapter.

The solver now accepts an explicit symmetric pair constraint. Ordinary unrelated islands and all detached bodies collide; containment-related envelope overlaps are contextual exceptions, NOT permission for marker overlap. A separate bounded endpoint audit checks all actual marker footprints and foreign-marker territory incursions. Running snapshots contain only survivor geometry plus reservation disks; no entering node is exposed as visible. The full endpoint is available only after the solver settles and passes the audit. Blocked/budget-limited solves withhold the endpoint. Snapshots are borrowed only in metadata, not mutable internal marker coordinates.

Verification: 19 focused solver/adapter native-test definitions passed in an isolated V8 harness against branch sources (10 prior solver, 9 new adapter). Existing free, collision, pinned and islands fixtures produced certified endpoints. Dense and nested fixtures remain blocked: collapsed siblings attached to a large contextual parent family can enter a growing child's reservation without triggering body contacts; nested child island ownership can leave sibling and ancestor marker conflicts. These failures are explicitly characterized by tests. They are NOT final acceptable behavior; do not normalize them as product limitations. Resolve by refining contextual ownership/reservation decomposition and local rank planning while preserving rigid motion, pin immobility and distant landmarks. Do not solve by disabling the audit or globally repacking unrelated branches.

Next: handle dense and nested cases, automatic detached classification and parent-relative/world-fixed pin semantics; then integrate staged survivor motion and collision-safe reveal/exit/rollback with the existing bounded clock and ProjectionTransition. Need swept/interpolated clearance verification and retargeting from actual painted state, including momentum across unchanged body memberships. The headless visible scene excludes exiting markers immediately; presentation must retain and animate them before releasing their reservation. The endpoint audit alone is not swept-path safety. No lab UI or production integration yet. Full native Node, architecture, benchmark and browser CI remain pending; no claim of native RED/GREEN or verified visual feel. Keep progress in this feature-specific plan to avoid shared handoff conflicts.

## Implementation checkpoint — contextual island packing

PR #84 merged with successful CI run 48742139385. Reproduced its dense and nested endpoint failures: broad contextual ancestor disks hid collapsed sibling branches from the contact solver; independent growing nested reservations could intersect through the ancestor exception. The first refinement settled both but displaced their root anchors (2.44 and 20.13 units respectively). The final refinement holds non-growing contextual ancestor anchors fixed for the duration of the disclosure.

The registry now accepts explicit contextualIds, independent of detachedIds. During disclosure, ancestors of growing families that are not themselves growing temporarily represent their direct branches as independent reservations. An already expanded branch remains a rigid island; a collapsed branch can act as a singleton. This is operation-local physical ownership, not a persisted detachment or logical reparenting. Pins remain fixed; contextual anchors are fixed in the solver only. Growing nested islands and contextual anchor disks participate in explicit contact constraints; the independent marker/territory endpoint audit is unchanged. This design deliberately decomposes a broad ancestor family during local expansion, trading one large enclosing disk for independently movable branch reservations; evaluate visual grouping and continuity in the lab before adopting it as production policy.

Verification: 32 focused reservation, registry, dynamics and disclosure tests passed in the isolated V8 harness against actual branch sources. Dense and nested fixtures changed from blocked to certified, zero conflicts, 62 and 103 ticks respectively; both root and distant landmarks unchanged. All eight existing layout-lab fixture endpoints certify (free, collision, pinned, dense, nested, islands, 1000, 10000). Sparse 10k disclosure preserves every prior node and requires no simulation ticks, 116988 collision candidates; no FPS or native benchmark claim. New regression tests cover contextual registry ownership, unchanged logical parents, retained pins, dense/nested and 10k. Full Node, architecture, benchmark and browser CI remain pending.

Remaining: automatic detached-pin classification, world-fixed persistence semantics and general contextual overlap handling beyond these fixtures. No visual integration or swept-path proof yet. Next priority is experimental layout laboratory integration through existing ProjectionTransition and BoundedMotionClock, with actual painted clearance gates, staged reveal/exit, bounded frame displacement, rollback for blocked solves, and last-intent retargeting. Keep production unchanged until those checks and user motion tuning pass. Do not equate certified endpoints with collision-safe motion.

## Implementation checkpoint — staged island laboratory motion

PR #85 merged; CI run 48743195038 succeeded. The existing Layout laboratory now offers **Island forces · staged reveal** in its solver selector. The new `IslandMotion` driver is owned by ProjectionTransition and uses its one existing viewport RAF; it reuses SceneMorph, EndpointPD and BoundedMotionClock. Production does not select this strategy. No new dependency.

Stages: (1) shrink/fade exiting or partially revealed markers at their actual positions before releasing their reservation; (2) plan complete hidden target reservations, advance the island solver at fixed 60 Hz with bounded admitted time and CPU checks, and paint survivors with rigid interpolation and a 12 CSS-pixel displacement cap; (3) wait for both a certified logical endpoint and the painted survivor catch-up, then reveal children. Contextual travel from the parent is used only when the path remains inside its own home disk and conservatively clears foreign reservation disks; otherwise grow/fade at the certified target. Collapse leaves survivors in place. A conservative relative linear swept-disk gate rejects new/deeper overlap of moving visible marker footprints and occupied reservation disks; blocked motion holds the last safe painted state and reports a conflict rather than committing a hidden unsafe endpoint. This gate allows existing overlaps not to deepen; it is not a formal proof about rendered label rectangles or arbitrary scenes. The reduced-motion path commits only an audited logical endpoint without painting travel. Retarget from actual displayed geometry; partial markers are cleared and replanned rather than frozen in intermediate slots. Velocity is not yet carried across replacement disclosure solvers, and the partial-marker exit policy is a conservative experimental choice, not ideal reversal feel.

Verification: 9 new focused transition/sweep test definitions passed in an isolated V8 harness against branch sources for the island strategy (unrelated strategies stubbed in that harness). All eight previous fixture expansions reached settled endpoints through ProjectionTransition; tests observed actual intermediate model poses, stage gating, rigid neighbors, fixed landmarks, 30-second stall admission, reversal, partial reveal, collapse, reduced motion and blocked fixed islands. Browser CI script now exercises the island option alongside the existing strategies, records real Canvas2D marker positions, checks staged reveal, frame stall, five rapid toggles, reduced motion, desktop/touch emulation and directional layouts. Browser checks were authored but not executed here; full native Node suite, architecture check, benchmark, visual review and physical-device tests remain pending. No claim that these tests verify every intermediate territory or that perceived motion matches FalkorDB.

Next: user playtest after CI/Pages deployment; add optional reservation overlay and motion parameter tuning, detached-pin fixture and real drop classification, carry momentum through stable memberships, refine interruption/exit/reveal paths and characterize dense/complex cases where the conservative sweep rejects motion. Measure actual 1k/10k browser frame and CPU budgets. Only then integrate production Structure. Feature-specific checkpoint avoids shared handoff conflicts.

## Revised invariant — strict leaf-family islands from the initial layout

User feedback on 2026-12-11 (dense laboratory screenshots): a collapsed branch appeared inside its parent's ordinary children, then expanded in the middle of them. The requested model is two independent islands: root + its true leaves, and project/branch + its true leaves. **This invariant supersedes the earlier contextual decomposition and ancestor-overlap exception for island-force mode.** A known branch remains an independent body even while collapsed (`childCount > 0`, or visible containment edges); it is not packed as a true leaf. Logical parent-child links remain intact. This is generic Structure geometry, not a predefined project entity type. Each visible marker has exactly one translation owner. All distinct reservation disks, including logically related ancestor/descendant disks, must have full clearance at settled endpoints. The root leaf group must translate rigidly; do not split it to make room for a growing branch. Explicit detached pinned leaves remain independent.

PR #86 was merged before this work. Implementation: `packIslandScene` plans initial/reset leaf-only local ranks, measures full reservations, places fixed bodies first and finds deterministic nearest clear translations for other bodies using existing interval geometry. Compact lattice placement is used for high-fanout unpinned radial leaf families. Cold placement is bounded and audited; impossible fixed overlap reports a conflict. The disclosure adapter plans entering leaf and branch ranks separately, removes contextualIds and all ancestor exemptions, uses the existing island dynamics to push complete rigid bodies apart, then independently audits marker and island clearance. Collapse shrinks known branch reservations without merging them into the parent's leaf group. Existing stage/clock and reduced-motion paths are retained.

The laboratory's island-force mode now initializes the strict layout on reset and when entering the strategy, through the existing transition. Legacy strategies keep their prior synthetic geometry; island fixtures use a genuinely separate remote island so stress tests do not misrepresent distant members of the root leaf family as stationary unrelated landmarks. Changing into/out of island mode resets the fixture for comparison. No production strategy changes.

Verification: 33 focused registry, disclosure, placement and motion test definitions passed in isolated V8 harnesses against branch modules (29 registry/disclosure/transition plus 4 placement). All eight strict lab fixtures have audited initial and expanded endpoints; dense intermediate model frames retain root leaf offsets and disjoint occupied disks, and the 10k remote island remains stationary in free disclosure. Browser regression added for actual dense initial/expanded canvas marker geometry and existing stall test now waits for strict reset; full browser CI, native Node tests and performance remain unverified here. The cold and live solvers use conservative circles; high-fanout and directional layouts may be large. Arbitrary dense constraints may still block; this work does not claim general swept label clearance, velocity carry across retarget, automatic detached-pin classification, or final FalkorDB motion quality. Next: playtest and tune with reservation visualization, then production integration only after approval.
