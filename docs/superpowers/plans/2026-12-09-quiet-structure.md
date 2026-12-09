# Quiet Structure canvas implementation plan

**Goal:** Reduce clutter in the user screenshot without changing hierarchy or layout. Apply only to Structure spatial projections; preserve Projects, History and native Folder behavior.

- [ ] RED: assert context-aware landmark and sibling label disclosure.
- [ ] GREEN: shared Structure disclosure policy, selected-only secondary metadata, no repeated parent names or expanded child-count text.
- [ ] Refine marker hierarchy and selected-only pin icons using the same marker bounds for drawing, picking, labels and cross-layer anchors.
- [ ] Compact floating actions, retain 44px touch targets and accessible names.
- [ ] Verify native and Chromium tests, capture screenshots and document remaining visual/device checks.
