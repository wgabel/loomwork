# Orbital indicators and cross-layer portals

Approved options 1 and 6. Replace Structure presence squares/circles with small colored arcs in fixed angular positions. When a Structure node is explicitly selected, expose temporary Projects and History portal buttons, with exact related counts (default Direct for leaf, Branch for non-leaf). Never make portals actual Structure nodes or change world-space layout. Unselected arcs are pointer shortcuts; selection/toolbar provides equivalent keyboard and touch access. Keep the existing selection outline, pin and layer palette. Reuse existing context navigation and anchor animation.

- [ ] RED: geometry, hit test, exclusion, deterministic placement, missing counts, and browser navigation tests.
- [ ] GREEN: shared pure CSS-pixel orbital geometry; render and reserve same bounds; pointer picking respects visible markers.
- [ ] GREEN: two reusable native portal controls and connector paths, place after existing label/toolbar packing, never overlap shell/markers/labels, fallback to toolbar when crowded.
- [ ] Integrate Radial/Cluster, lifecycle, keyboard, touch, reduced motion; Folder retains current toolbar.
- [ ] Verify native and Chromium CI, document visual/device evidence separately.

No new frame clock, no per-node DOM, no new domain/persistence or fake graph identities. Preserve existing count query semantics and read-only behavior.
