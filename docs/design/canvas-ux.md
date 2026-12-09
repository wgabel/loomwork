# Canvas UX

At overview zoom the user should distinguish organization groups and scope. At intermediate zoom expose departments and teams; at detail zoom reveal people, labels, work and links. Density is a function of zoom and available viewport, not a fixed always-on label count.

Use semantic labels and consistent symbols for entity types; keep selection visible independently of color. Include a clear current scope and orientation affordance. Avoid label collision and line tangles; prioritize selected, focused and nearby entities. Provide a keyboard-accessible tree/list route to all essential actions. Use shared entity IDs across projections; no duplicate model per view.

Do not force a renderer rewrite without measured evidence. Keep scene generation, spatial index, camera, rendering and input distinct. Reuse prepared buffers, batch styles, cull offscreen nodes and preserve idle behavior. Test touch, narrow canvas, 1k/10k nodes, expansion/collapse, interrupted view morph, long labels and external clusters when implemented.

## Canvas interaction slice

The canvas now supports two-finger pinch with a moving midpoint, single-finger pan and larger touch hit tolerance. Pointer selection during morphs uses the rendered scene and filters nodes that are exiting the destination; manual pan/zoom takes over the camera while geometry continues moving. Radial labels are prioritized selected > company > department > team > person, with screen-space occupancy and a viewport-scaled budget. Folder labels remain row-aligned. These are first-pass rules, not a fully adaptive clustering or semantic accessibility implementation. CDP touch simulation and unit tests cover the gesture contract; physical-device and visual review remain required.

## Manual placement

Radial layout preferences are local to the browser and dataset, independent of domain records. Drag thresholds distinguish click from movement. Touch hold arms dragging; pinch cancels a preview, and pointer cancellation/Escape discard it. Existing geometry is translated in place with a static index for fixed nodes and a moving subset, then a single projection/index rebuild commits a drop. Branch reset also removes hidden descendant pins. Folder mode ignores radial pins. Pinned offsets persist through reload, collapse, layer switches and automatic recomputation relative to their parent anchor. Explicit reparenting invalidates an outdated placement. Collision avoidance is bounded at drop, not a global packing solver.

## Semantic label slice

Radial labels use fixed 14px identity and 12px metadata, packed in screen space. At 16 CSS-pixel projected node radius, entity type and direct child count become eligible; at 28px, parent name and optional nonzero open work become eligible. These provisional thresholds do not change positions or scope. Names have priority over metadata; selection prioritizes name and detail independently of zoom. Company names remain eligible at overview scale. Optional rows cannot displace accepted names; separate area budget, bounded widths, ellipses and viewport clamping limit density. Selected toolbar anchor includes all rendered label rows. Folder row representation is unchanged. See [canvas-first roadmap](CANVAS_FIRST_ROADMAP.md) for evidence and pending exclusions, hysteresis and density refinements.

## Collision-aware label placement

Radial label packing reserves visible node marker bounds and real shell/control rectangles in CSS pixels. Try at most four nearby placements (below, above, left, right), preserving selected/company priority and one name for coincident anchors. Optional rows cannot overlap accepted identities or reserved regions. A contextual overlay resolver prefers a position clear of accepted labels, then reclaims only necessary other label rows if no fully clear position exists; the selected anchor and shell remain hard exclusions. Above-node labels carry identity only. No world-space rearrangement, new render loop or per-node DOM. Conservative rectangular obstacles and fixed candidate order are intentionally provisional until browser performance and density are evaluated. Hysteresis, clustered landmarks and other atlas layers are later slices.


## Pin marker refinement

The previous three-segment marker could resemble a 7. Use a muted, symmetric outline pushpin with a separate needle, drawn in fixed CSS pixels. `pinMarkerBounds` is the common visibility and bounds contract for the radial renderer and collision packing; selected toolbar anchors also include the icon. Only strict `pinned === true` placements at a readable marker radius receive the icon; folder mode and automatically positioned branch descendants do not. Existing stored placements are preserved. Tests: 17 targeted pin, label-placement and manual-layout cases passed in an isolated V8 harness. No reproduction of every node being pinned was found in the deterministic projection; actual user screenshot/browser state not available. Full CI and rendered review pending.


## Cluster projection
An optional compact Structure layout packs visible subtree territories, with tighter leaf spacing and larger gaps between branch territories. Previous valid sibling offsets are preferred during incremental expansion; unchanged territories are placed before changed ones. The selected root stays fixed where possible, and a growing territory may translate if necessary. Shared labels, colors, input, camera and morph remain unchanged; Cluster and Radial have independent local placement preferences and camera poses. No visible enclosing boxes or continuous simulation. See [Cluster projection](CLUSTER_PROJECTION.md).

## Quiet spatial disclosure
Structure names follow zoom **and** active context. Root and major branch names remain eligible; deeper names require higher zoom, or selection of the containing branch. Keep selected identity and ancestors, local siblings/children and hover identity; unrelated deeper markers remain present but subdued. Remove redundant ancestry and expanded child-count text, show count inside a readable collapsed marker (plus fallback), and allow only selected open-work metadata when enabled. Pin glyphs appear on selected/hovered nodes; independent manual positions remain unchanged. Cap rendered marker radii in CSS pixels by structural depth; drawing, labels, picking and context anchor share the cap. Projects/History semantic labels and Folder rows retain their current contract. No new control panels or render loops.

## Direct contextual creation
Projects provides + Project even for an empty writable context. Selected project actions include Edit, Task, History and More; task actions include Edit, History and More. Creation uses the existing inspector and shared project/task forms. Participants are explicit, separate from ownership and assignment. History uses New entry with context references and Cancel. Save selects the created record, switching to All only if needed. Read-only examples remain non-editable.

## Orbital indicators and cross-layer portals
Replace abstract presence squares with short project (upper-left, mint) and history (lower-right, gold) orbital arcs outside the selection outline. The two angular positions distinguish layers in addition to color. The arc is a pointer shortcut to the same contextual navigation. On explicit selection, up to two temporary native portal buttons display related counts; collision-aware screen-space placement avoids visible markers, labels, shell and the shared toolbar. If space is insufficient, keep the toolbar as fallback. No fake entities, world-coordinate changes, per-node DOM or new frame scheduler. Folder keeps its existing accessible actions. Counts follow the existing default Direct/Branch queries; never imply direct ownership or attendance.

## Deselect without resetting the map
Click or tap empty space, or press Escape with the canvas/treegrid focused, to clear the active selection. This removes identity emphasis, inspector content, floating actions and portals without changing the current camera, expansion, scroll, layout preferences or active Projects/History scope. Pan, wheel, pinch and drag are not clicks. An active drag is cancelled first; an open menu or focused panel handles Escape before shell-level deselection. Dirty editors ask before clearing and pending saves block it. Structure starts on the existing root context, but an explicit clear has a nullable selection that survives snapshot refresh and makes the next layer open All; explicit Direct/Branch scope can use the root as its anchor. Overview breadcrumbs retain their existing fit behavior.
