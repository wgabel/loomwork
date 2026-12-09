# Motion

Normative acceptance: [Context and predictable transitions](../../REQUIREMENTS.md). All discrete visible geometry changes must transition from the actual displayed state, including layout commits, resets, nudges, data-driven movement and fit. Normal-motion browser evidence must show intermediate frames; testing only reduced-motion or final coordinates is insufficient.

- Motion explains state and spatial continuity; avoid ambient decorative animation and continuous idle redraw.
- Graph projection morph: current baseline 450 ms; evaluate 280–450 ms for hierarchy changes with real measurements. Preserve stable IDs; enter from visible parent and exit into surviving ancestor. Animate existing geometry and camera together where needed.
- UI panels: proposed 160–240 ms, ease-out on entry, fast exit. Hover/pressed feedback 80–140 ms. Respect reduced motion by settling immediately or using nonspatial feedback.
- Repeated actions retarget current rendered positions and opacity. Last intent wins. A pending domain command is separate from visual motion. Never gate a business operation behind an animation completion event.
- Pan and zoom are direct manipulation; do not introduce laggy easing while dragging. Preserve camera context on selection/inspection and avoid refitting on every trivial state change.
- Use the existing SceneMorph/renderer contract and one RAF scheduling path. No per-frame domain mutation, no per-frame grid rebuild, no unbounded animation buffers.
- Verify at 30% and 70% interruptions, quick repeats, reduced motion, keyboard and touch. Record p95 frame interval and CPU update/draw separately at 1k and 10k nodes. Targets from architecture: 16.7 ms desktop, 33.3 ms mobile; headless CI is not proof of device performance.

During morphs, pointer hit tests use currently displayed geometry, and direct manipulation takes ownership of the camera without canceling the geometry animation. Target-only eligibility prevents selecting a disappearing node. The transition still settles in one frame scheduler.

Organization and project node clicks use the same CameraMotion tween (320 ms smoothstep and logarithmic zoom, retargetable from the current camera). Organization selection centers the chosen node at an appropriate detail scale without changing the visible hierarchy; folder rows keep left alignment. Direct gestures cancel the tween, reduced motion settles immediately, and inspector resize retargets in-flight focus. Explicit Focus, double-click, ancestor breadcrumbs and search now reveal the ancestor path and selected branch within the unchanged forest. Newly visible geometry uses the existing 450 ms projection transition, including its camera target for the selected node, parent and immediate children. An already visible expanded branch needs only the shared camera tween. Reduced motion and interruption continue to use existing mechanisms. No second RAF loop is introduced: the company scheduler advances camera motion even during geometry morphs, and the atlas maps use their existing render loop.


Cross-layer identity motion uses one shared context anchor, source marker bounds before LayerDeck.sync(), and the existing 480 ms layer duration/easing. It moves to a compact upper-left dock below the landmarks (also on phones); back navigation uses the destination viewport's preserved camera and animates back toward the source marker. Interruptions cancel/retarget the single WAAPI animation, reduced motion settles immediately. The dock and scope controls participate in canvas label exclusions; no per-node DOM or new animation frame loop. Presence marks use square (project) and circle (history), with semantic counts at detail zoom. Selected-node actions expose keyboard-accessible navigation.

Selected context portals follow the current rendered anchor on the existing frame clock. Dashed connectors are screen-space feedback; the actual navigation uses the existing ContextAnchor/LayerDeck transition. There is no independent animation or ambient redraw; reduced-motion mode remains immediate.


## Selected production Structure motion (PR #63)

The user preferred endpoint and live PD equally and chose to finish with the simpler endpoint strategy. See [experiment results](PD_LAYOUT_EXPERIMENT_RESULTS.md). Radial/Cluster local disclosures now use retained logical scene geometry, incremental collision-aware endpoints, and bounded damped progress. The original 450 ms reference duration applies only to bulk/cross-projection morphs with bounded admitted time; local PD duration is adaptive. Structure camera-only motion uses the same bounded clock, not a second scheduler. A suspended tab resets clocks; reduced-motion changes settle active transitions. Explicit cold resets and topology changes may legitimately rearrange geometry, while ordinary expansion/collapse preserve landmarks. No new layout view or live solver in production. Existing non-Structure motion remains separate scope.
