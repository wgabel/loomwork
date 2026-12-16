# Unified atlas canvas — staged migration

Approved direction: one canvas for Structure, Projects and History; Projects reuses structure IDs as small linear ownership landmarks, projects and tasks extend to the right. Task selection expands a dedicated editor on the right while shrinking the canvas.

## First slice
- Remove the extra project/history canvas elements. Keep existing layer-specific controllers temporarily, but attach all of them to the one canvas and gate their drawing/gestures by the active layer.
- Replace layer surface translations with the shared SceneMorph screen-space transition driven by the active viewport frame scheduler. Preserve node IDs, retarget from displayed geometry, honor reduced motion.
- Use deterministic pruned ancestry and distinct ownership/project/task geometry. Scope query unchanged; relationships do not create ownership.
- Check browser identity, animation intermediates, navigation interruption, keyboard, mobile, folder projection, resize and idle frame behavior. Check npm test, npm run check:architecture, npm run benchmark, browser checks.

## Task editor slice
The existing live task form is exposed in an animated right-side split for editable workspaces (bottom split on narrow phones). Preserve dirty/pending revision guards, focus and keyboard escape.

## Follow-up
 Consolidate the remaining controller/runtime state after the first slice is verified. Keep History chronological unless a separate layout is approved.

These slices are not the final architecture: the existing per-layer viewport state and drawing adapters are retained to limit regression risk. Local git clone was blocked by DNS in the agent environment; the connector can publish a review branch but local build/browser evidence is unavailable. Do not merge before CI and rendered review.
