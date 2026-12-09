# Semantic entity exploration implementation plan

> For agentic workers: use Superpowers executing-plans, TDD and verification-before-completion; Impeccable Operate/Distill and Loomwork design/motion guidance apply.

Goal: Replace the inspector's ordinary reading and actions with spatial context and explicit task-specific editing. No fourth atlas layer.

Architecture: preserve entity IDs and geometry, existing camera/semantic label machinery, shared action discovery, revisioned commands and EditorSession. A separate small fixture laboratory tests interaction before production migration; its data and DOM must not enter production runtime.

## Slice 1 — isolated lab
- [ ] Add pure detail eligibility with hysteresis and selected-only deep details; test thresholds and deselection.
- [ ] Add deterministic fixture, native selectable markers, actual camera zoom, compact contextual actions, one anchored detail overlay using existing placement helper; test rename/add/color on isolated fixture only.
- [ ] Provide crowded/normal scenario, keyboard zoom and selection, reduced motion, narrow fallback; retain prior production inspector.
- [ ] Verify actual intermediate geometry, interrupted zoom, anchor placement, narrow/desktop screenshot and touch; no endpoint-only acceptance. Open lab at src/labs/exploration.html (served locally or in Pages build).
- [ ] Review interaction with user before migration. No production changes in slice 1.

## Subsequent slices
1. Extend shared semantic labels with selected context using actual application query contracts. Compare adjacent vs within-node detail using laboratory evidence. No geometry changes or automatic scope/disclosure changes on zoom.
2. Move rename, add, color, move, link and placement operations to one shared contextual action surface. Reuse EditorSession, command discovery, forms and revision API. Preserve all existing operations, read-only and conflict behavior.
3. Add explicit anchored reading/editing for complex project/task/history content, with return restoring context, camera and focus. Reuse existing editors; no artificial relations.
4. Integrate across Structure spatial and folder projections, Projects and History. Preserve independent layer state and accessible alternatives.
5. Remove obsolete inspector shell only after parity and regression evidence. Optional relationship constellation is a separate experiment, not required.

## Acceptance
No permanent inspector for reading. Semantic detail is proportional to zoom and selection, does not move unrelated nodes or alter islands, scope or collapse. Explicit actions remain reachable at small viewport, keyboard and reduced motion. All real mutations remain CLI/API compatible. Preserve current renderer, frame scheduler and draft guards. Run npm test, npm run check:architecture, npm run benchmark, npm run benchmark:browser, and actual screenshots before production integration. Record limitations honestly.
