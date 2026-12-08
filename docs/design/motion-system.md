# Motion

- Motion explains state and spatial continuity; avoid ambient decorative animation and continuous idle redraw.
- Graph projection morph: current baseline 450 ms; evaluate 280–450 ms for hierarchy changes with real measurements. Preserve stable IDs; enter from visible parent and exit into surviving ancestor. Animate existing geometry and camera together where needed.
- UI panels: proposed 160–240 ms, ease-out on entry, fast exit. Hover/pressed feedback 80–140 ms. Respect reduced motion by settling immediately or using nonspatial feedback.
- Repeated actions retarget current rendered positions and opacity. Last intent wins. A pending domain command is separate from visual motion. Never gate a business operation behind an animation completion event.
- Pan and zoom are direct manipulation; do not introduce laggy easing while dragging. Preserve camera context on selection/inspection and avoid refitting on every trivial state change.
- Use the existing SceneMorph/renderer contract and one RAF scheduling path. No per-frame domain mutation, no per-frame grid rebuild, no unbounded animation buffers.
- Verify at 30% and 70% interruptions, quick repeats, reduced motion, keyboard and touch. Record p95 frame interval and CPU update/draw separately at 1k and 10k nodes. Targets from architecture: 16.7 ms desktop, 33.3 ms mobile; headless CI is not proof of device performance.

During morphs, pointer hit tests use currently displayed geometry, and direct manipulation takes ownership of the camera without canceling the geometry animation. Target-only eligibility prevents selecting a disappearing node. The transition still settles in one frame scheduler.

Organization and project node clicks use the same CameraMotion tween (320 ms smoothstep and logarithmic zoom, retargetable from the current camera). Organization selection centers the chosen node at an appropriate detail scale without changing the visible hierarchy; folder rows keep left alignment. Direct gestures cancel the tween, reduced motion settles immediately, and inspector resize retargets in-flight focus. Explicit inspector Focus and ancestor breadcrumbs retain their existing subtree navigation semantics. No second RAF loop is introduced: the company scheduler advances camera motion even during geometry morphs, and the atlas maps use their existing render loop.
