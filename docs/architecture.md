# Architecture — initial decisions

## Product boundary

The organization tree is a primary navigation projection: company → departments → teams → people. Work items, assignments, membership and permissions will become independent domain concepts. A person may eventually belong to multiple teams without duplicating their identity. A task may belong to a project and be assigned to a person; neither ownership nor permissions can be inferred from screen coordinates.

## Modules

- `src/domain/organization.js`: normalized read model and containment validation, independent of browser.
- `src/application/workspace.js`: navigation and expansion state; search, focus, selection.
- `src/infrastructure/demo.js`: deterministic synthetic data provider.
- `src/canvas/layout.js`: pure deterministic radial scene, based on the visible tree; leaf-weighted angular sectors with separate depth rings.
- `src/canvas/spatial.js`: grid-based world-space node index.
- `src/canvas/camera.js`: coordinate transforms and fit.
- `src/canvas/renderer.js`: Canvas2D drawing, viewport filtering and detail thresholds.
- `src/canvas/interaction.js`: browser pointer and wheel input.
- `src/main.js`: composition root and accessible DOM shell; connects domain/application state to scene and renderer.

The domain knows nothing about coordinates, rendering, browser or synthetic data. The renderer consumes a read-only scene with positions, edges and styles, not domain objects. Application operations do not depend on Canvas2D. In a later slice a WebGL renderer can replace the existing renderer behind the same scene/camera contract. No service locator or event bus is required for this slice.

## Performance

Keep normalized IDs and adjacency indexes. Build a scene only when focus/expansion changes; selection and camera changes invalidate only rendering. Coalesce invalidation into a single animation frame, cap backing-store DPR at 2, cull nodes through a uniform spatial grid and use edge bounding-box filtering and batched edge strokes. Edges currently require a linear scan; measure whether an edge index or GPU buffers are justified. Labels and person dots have scale thresholds. Collapsing branches reduces geometry; zooming alone does not mutate the hierarchy.

Cold Radial uses visible leaf weights; Cluster uses hierarchical territory packing. StructureScenes retains independent per-workspace/view logical endpoints and uses incremental collision-aware placement for ordinary local disclosure. Explicit bulk/reset and incompatible topology can use cold placement. The shared scene morph uses bounded endpoint PD for local motion; live relaxation remains experimental. Logical scenes are transient presentation state, not domain data. See design/PD_LAYOUT_EXPERIMENT_RESULTS.md for scope and measured limitations.

Performance acceptance targets (not yet verified): 10,000 nodes, 60 FPS desktop pan/zoom (p95 frame ≤ 16.7 ms), 30 FPS mobile (p95 ≤ 33.3 ms), no continuous idle render loop, scene generation ≤ 250 ms on a representative desktop. Browser measurements must record hardware, browser, DPR, visible nodes and frame timings; Node benchmarks measure model/layout/index only. GPU rendering is a candidate if Canvas2D misses targets, not a default complexity tax.

## Future backend

Start with a modular monolith, not microservices. A relational database with tenant-scoped IDs, parent relationships, membership joins, work items, revisions and explicit authorization is a reasonable starting point. Establish API contracts, validation, concurrency and audit log when real persistence is introduced. Use authorization on the server for every query and mutation. Do not store real employee data in public demo assets. Technology selection for the backend is intentionally deferred.

## Projection and headless command contracts

The radial and folder projections implement a common scene contract and preserve the same visible entity IDs. A projection registry is the extension seam. Interpolate positions and geometry by ID, and interpolate the camera during the 450 ms transition; honor reduced motion. Current renderer uses a shared drawing path with a table blend. Folder view orders the tree in preorder and uses fixed-height rows with indentation and type columns. Pan/zoom remains available. The prepared morph reuses intermediate geometry and draws once per frame; browser measurements are required before claiming scalability. Pointer selection is disabled during transitions.

Application commands are serializable data, validated through applyCommand and Organization. CLI and browser transport adapters use the same local HTTP API, which owns revision checking and persistence. The browser inspector and CLI call the same OrganizationClient.execute contract. Core model and commands do not import browser, CLI, Node or HTTP modules. The command adapter has no presentation dependencies. The local server binds loopback and uses an ignored JSON file with atomic replacement, not a production database. Authentication, authorization, multiple processes, auditing and actual accounts are deferred.

## Prepared morph and browser verification

SceneMorph owns reusable intermediate node and edge records. It matches IDs once and updates coordinates in place; a linear viewport query is used while geometry moves, with the normal spatial grid rebuilt only on completion. The animation draws in one requestAnimationFrame callback; interrupted transitions use the current intermediate scene as their next start. At rest no animation frames are scheduled. Folder rows use tighter vertical culling; settled folder edges are omitted. Label density remains scale-dependent. Browser instrumentation emits transition frame interval and CPU draw/update percentiles as a custom event. CI executes real Chromium transitions and validates CLI-to-browser synchronization; the headless runner is not a representative end-user GPU benchmark. No hard FPS threshold is imposed on shared CI hardware.

## Node inspector

One presentation-neutral describeEntity query exposes properties, valid parent candidates and contextual add actions derived from domain containment metadata. The web inspector is an isolated DOM adapter, composed with shared primitives, that invokes the same revisioned command API as CLI. Editing is explicitly saved, with immutable ID/type and editable name/parent. The inspector is independent of projection and renderer. Local workspace supports writes; synthetic datasets remain read-only. Automatic refresh is deferred while a form has a draft or mutation is pending; stale revisions are rejected by the server, and the user can discard the draft and refresh. Selection changes replace the draft. No delete operation or account provisioning is implied.

## Static deployment

GitHub Pages hosts a static build containing only index.html and browser source modules. A build-time hosting flag selects BrowserWorkspace rather than the HTTP client. Both implement snapshot/execute and reuse the domain command contract. Static demo persistence is localStorage, not a server, shared account, or concurrency-safe multi-user database. The HTTP adapter remains the default for local development and CLI synchronization.

## Animated branch changes

Branch toggles and bulk expand/collapse reuse the same 450 ms projection transition as view changes. SceneMorph prepares a union of stable IDs and edge endpoints; entries grow and fade in from their nearest previously visible ancestor, exits shrink and fade into the nearest surviving ancestor, and surviving nodes interpolate to their new layout. Retargeting starts from the current intermediate geometry and opacity. Geometry is discarded only at completion. The folder view preserves the toggled row's screen position; bulk actions and radial actions animate camera fit. Reduced motion is respected. No application commands or domain state are coupled to animation; labels and edges respect transition opacity. Browser tests cover bulk transitions and inspector toggles.

## Organization forest and collaboration

One internal primary company and explicitly typed vendor/contractor/partner roots share a workspace. Legacy root records normalize to internal; stable IDs and hierarchy remain unchanged. The workspace overview projects all roots; focus scopes to one subtree. No artificial business entity is inserted. Collaboration links are a separate validated collection (external company to internal company/department/team); snapshots preserve them in local HTTP and browser storage, missing arrays default to empty. Cross-company moves are rejected until an explicit transfer workflow exists. Both projections retain stable IDs; radial layout packs external clusters to the right of the primary cluster with independent containment edges. Collaboration lines are dashed, and hidden internal endpoints roll up to visible ancestors. Folder mode exposes root rows and inspector links rather than drawing dashed lines through rows. Link/unlink and external add use the same commands as CLI. No permissions are inferred from relationships.

## Work management v1

WorkPortfolio is a separate immutable domain collection attached to the revisioned organization aggregate, with projects, work items, indexes by owner/project/assignee and open counts by organizational ancestor. Projects have an owner (company, department or team). Items belong to projects and have one team/person assignee, including external company members. Status is todo/in-progress/done. Dependencies are references between work items (including cross-project); missing references, duplicate edges and cycles are rejected with a linear DAG validation. Blocked is derived from unfinished predecessors, advisory rather than an enforced transition constraint. Commands are shared by API, browser storage and CLI. Old snapshots missing work default to empty. IDs are globally unique across nodes, collaborations, projects and work items. No project ownership or work assignment modifies containment or grants authorization. The contextual inspector exposes work owned by or directly assigned to the selected node; primary root shows all projects. The work overlay shows unfinished assignment counts rolled up by hierarchy, using projection-time metadata rather than frame-time domain queries. No separate task nodes, comments, due dates or full board yet.


## Atlas layer prototype

LayerDeck owns presentation-only layer navigation. Three persistent Canvas2D surfaces form a single composited workspace, rather than a single physical canvas buffer: the existing company graph stays mounted, project and history projections reuse Camera, SpatialIndex and bindCanvas. Per-layer viewport dimensions are independent of CSS transforms; transforms and opacity compress departing layers and reveal the next from below, with noninteractive compressed landmarks above. This avoids layout/index rebuilds on animation frames. Rail buttons use accessible names, current step and arrow/Home/End navigation; lower layer selection uses a bounded search list and read-only inspector. The organization graph and its existing edit/CLI operations remain intact. projectsInContext matches ownership/assignment ancestry, never infers person participation from team assignment. Actual projects render directly from WorkPortfolio; if empty, an isolated synthetic portfolio is used and marked. History is fixed fictional data with UTC day arithmetic for calendar spacing, including empty days and multiple meetings per day. No journal persistence, note editing, project steps, or cross-layer note links are included yet. Individual cameras are preserved while layers switch; dataset changes reset the prototype. DOM surfaces are inert when inactive, and reduced motion disables transition. These visual projections are not permission enforcement.

## Context breadcrumbs and identity colors

Optional validated six-digit hex color on organization nodes, projects and tickets; absent/cleared color inherits the deterministic presentation palette. Shared set-color command dispatches through the existing revisioned aggregate and API/CLI/browser storage; null removes the override. No new storage or separate breadcrumb color table. The pure palette resolver caches by immutable organization and is used by both projections, atlas maps and header breadcrumbs. Project focus camera target is computed from its subtree bounds, or a detail target for tickets, and interpolated by the existing map draw scheduler; direct gestures cancel camera motion. Layer deck remains separate from camera navigation. Breadcrumbs replace overview and project-scope buttons. History records are still examples; no editable space entity exists yet.

CameraMotion is a pure shared camera tween driven by the caller's existing frame scheduler. The company canvas and atlas maps reuse it; focus targets are projection-specific. Company selection changes only selection and camera pose, not containment or visible hierarchy. When a selection occurs during a geometry morph, the camera tween takes over automatic camera motion while geometry settles. Manual pan/zoom cancels only the camera tween; no per-frame projection or spatial index rebuild is needed for selection.

## Local manual organization placement

LayoutPreferences is presentation state injected into Workspace, with validated parent-relative branch anchors and independent self offsets. The radial projection applies these overrides parent-before-child to the automatic geometry, then recomputes edge bounds. BranchDrag prepares affected node/edge sets and uses a static SpatialIndex plus a moving subset during preview; no domain mutation, force simulation or per-pointer full projection rebuild. On drop a bounded collision search tries small translations without moving other branches. Preferences persist under a versioned per-dataset browser key; reset/unpin and reparent invalidation are independent of API revisions. Hidden descendants inherit branch translations and retain nested pins. Folder projections are unchanged. Pins are personal browser state, not shared across browsers or CLI. No additional layout algorithms are included in this slice.


## Native table and common viewport runtime (2026-12-09)

`src/canvas/viewport-runtime.js` owns shared frame coalescing and camera resize/zoom/focus lifecycle. Companies and both AtlasMap instances consume it; each adapter still owns scene geometry, selection policy and its rendering port. The existing SceneMorph handles radial/folder geometry transitions. `src/presentation/folder-geometry.js` defines row window/scroll calculations and the camera endpoint for a native table. `FolderTable` materializes only visible rows plus a fixed overscan, using the existing folder scene and stable IDs. It stores viewport/density state only, calls the existing workspace navigation/selection/toggle functions, and never mutates organization data. The canvas remains mounted but inert and visually hidden while the treegrid is settled. A single ContextToolbar is mounted on the active surface, docking in the table footer; action capability discovery is separate from renderer geometry. Existing CLI/API operations remain authoritative. Distinct layouts are intentional; interaction duplication is not.


## Generic Structure POC (supersedes typed containment)

The first atlas layer is Structure. `Organization` is the current aggregate implementation name; it validates a forest of untyped `{id,name,parentId,color?}` records. The first root in input order is the navigation landmark. Multiple roots are allowed; no semantic kind, organization type or root-role fields are persisted. Iterative traversal validates root reachability/cycles and caches structural depth/root membership. Every node may have children, own projects and receive work. Reparenting stays within a root and rejects self/descendant cycles. The existing separate root-to-primary-node link contract remains structural, not a company type restriction. Both projections use depth and child counts; the scene-only `kind: 'node'` discriminates structure markers from project/ticket/history markers. Parent search bounds choices at 30. Folder indentation is visually capped while actual depth remains available.

The user explicitly rejected backwards compatibility for this POC. Old schemas are rejected; there is no migration or compatibility alias. New browser storage and default server data file start fresh; old files/keys are untouched. CLI add no longer takes --kind or --organization-type. Existing endpoint and module names remain internal implementation names, not separate compatibility implementations.


## Dual database persistence (2026-12-09)

The user requires both local laptop operation and static GitHub Pages deployment. Use Node's built-in `node:sqlite` (Node >=22.13.0) on the local server and native IndexedDB in the static browser. The UI and CLI continue to consume `snapshot()/execute(command,revision)`; the existing HTTP API stays unchanged. `src/application/workspace-state.js` validates the revision and applies the same domain command in both adapters. `src/infrastructure/workspace-rows.js` maps immutable snapshots to individual ordered records and computes row-level changes. Position fields preserve sibling/root/dependency order. Separate metadata, nodes, relationships, projects, work_items and dependencies tables/object stores. SQLite has deferred foreign keys, status/uniqueness constraints, indexes, WAL and BEGIN IMMEDIATE for writes; consistent reads use a transaction. IndexedDB uses one readwrite transaction across all stores for revision check, validation and updates; success is returned only after oncomplete. No automatic migration or fallback writes. No runtime packages. The Pages build excludes the Node-only adapter.

Existing localStorage remains only for canvas layout preferences. The prior POC JSON and workspace localStorage are left untouched but not loaded. Default server file is .loomwork/workspace.sqlite; browser database loomwork-structure. Databases are independent; no server or shared database on Pages. Local server remains loopback-only, unauthenticated, not production-ready. No encryption or cross-device synchronization; plan explicit import/export and backups separately. Snapshot reads and aggregate validation remain O(workspace size); writes touch only changed rows. Future journal/attachments can add records without serializing the entire workspace as one JSON blob.


## Workspace snapshot acceptance (R1a, proposed PR #27)
`workspace-state.js` owns shared snapshot hydration and the client-side `WorkspaceSync` generation/revision state. Its synchronous acceptance callback receives a validated Organization; rejected generations and older revisions do not hydrate or apply. Refreshes require a strictly newer revision, command responses also accept equal revision, and initial load accepts revision 0. Revision advances only after successful hydration and application. The composition root still owns the dataset selector, interaction/dirty/pending guards, selection, animation, status text, polling and adapter choice. SQLite/IndexedDB still execute the same revisioned command boundary; there is no new transport or persisted schema. Optional absent/null collections normalize as they already did in the UI. No generic request framework.


## Explicit application contracts (R1b)
JSDoc command types live beside their dispatch implementations: `StructureCommand` in commands.js, `WorkCommand` in work-commands.js, composed into `Command`. Each of twelve variants states required and optional properties. Domain record/status types live in organization.js and work.js; workspace-state.js defines normalized WorkspaceSnapshot, looser WorkspaceSnapshotInput for hydration, and the asynchronous WorkspaceClient interface used by HTTP and IndexedDB. SQLite exposes the same command/snapshot shapes synchronously. Row mapping references the normalized snapshot. Update color omitted means no change; null means remove custom color. These describe valid input, not a new validation layer. Untrusted CLI/HTTP input still requires existing runtime checks; parser narrowing and checkJs enforcement are not yet implemented. No runtime, schema, package or UI changes.


## Shared editor session (R2a, proposed PR #29)
Structure Inspector and Project AtlasController use the same presentation-only EditorSession. It owns registered draft checks/controls, pending save guard, captured revision, discard confirmation and completion scoped to a render view. Existing colorEditor and renderWorkSection are reused unchanged. Content, navigation, status wording and controls remain local to each inspector; History remains read-only. Pending stays active across a save-triggered rerender; an obsolete completion cannot unlock or announce into another session. Control restoration retains each control's pre-save disabled state rather than enabling every control unconditionally. No DOM construction, storage, transport or domain logic is introduced into EditorSession. Cross-layer success announcement routing is intentionally deferred to R2b.


## Shared work query facts (R3a)
`work-query.js` is the canonical presentation-neutral source for `projectProgress(items)`, `entityPathLabel(org,id)` and `describeWorkItem(org,item)`. Structure details and the selected Projects inspector share full path, project title and dependency facts. Project canvas reuses progress for its already fetched project items, while retaining direct indexed short-name lookups and domain `isBlocked` calls rather than constructing full inspector details for every marker. No change to geometry, labels, ordering, selection, storage or work commands. Move eligibility and bounded link search are separate R3b work.


## Authoritative move eligibility (R3b)
Organization's existing root/depth validation traverses the forest iteratively in depth-first order and privately records half-open subtree intervals. `canMoveTo` remains the sole eligibility rule: both IDs must exist, source must not be a root, both belong to the same root, and the proposed parent must lie outside the source subtree. The interval comparison is O(1), so discovery does not allocate ancestor paths or build a second descendant set. Construction remains O(nodes + edges), with O(nodes) additional private index storage; input/child/root ordering and persisted record shapes are unchanged. Inspector parent search calls this domain capability and only constructs labels for up to 30 matches; current eligible parent remains first. Collaboration-link search remains separate follow-up work.


## Bounded collaboration discovery (R3c)
Organization owns `canLinkTo(externalId,internalId)`, shared by construction validation and discovery. An indexed endpoint-pair set prevents duplicate links without scanning all links for every candidate; record ID collision validation remains separate. Only a non-primary root can link to an unlinked node in the primary root. The inspector's existing parent search and collaboration search share the same bounded choice loop: up to 30 results, case-insensitive name matching, full paths only for returned choices, eligible selected value first. Native search/select controls share `searchableNodeSelect` in dom.js; commands, accessibility labels, explicit save and editor pending guards remain in the existing inspector. No new CSS, framework, storage schema or dependencies.


## Shared canvas foundation (R4a)
The existing viewport-runtime.js owns resizeCanvasBackingStore(canvas,width,height,dpr), normalizing CSS dimensions and clamping DPR to 1..2. CanvasRenderer and AtlasMap use this same helper, avoiding backing-store resets when pixel dimensions are unchanged. Each renderer still owns its drawing dimensions; ViewportRuntime owns camera resize and cancellation, and callers retain fit/retarget/invalidation policies. The existing camera-motion.js owns interpolateCameraPose(camera,from,target,t), shared by focus and Structure projection morphs: linear translation, logarithmic zoom, exact endpoints, no shared camera instance. Easing, durations, input interruption, native folder scrolling, scene/index ownership and existing independent frame schedulers remain unchanged. No new runtime module or dependencies.


## Shared scene/index ownership (R4b)
Each existing ViewportRuntime owns its displayed scene and matching index, independent of other layers. setScene(scene) builds a settled SpatialIndex; setScene(scene,index) borrows the existing moving query index from SceneMorph or BranchDrag; setScene(null) clears both. No automatic identity-based caching because drag geometry can mutate in place. Camera resize, pan and zoom do not rebuild the index. Structure, Projects and History use the same ownership contract; AtlasMap retains its scene getter for controller queries. Navigation, selection, destination scene, native folder scrolling, morph timing and drag policies remain with existing adapters. No new runtime module or dependencies.


## Shared picking infrastructure (R4c)
ViewportRuntime.pick(point,options) is the common entry point for all three canvas layers, using the owned scene/index/camera. The existing pickScene keeps destination/opacity filtering and the morph table-row branch, and delegates radial nearest-center queries to hitCircular in spatial.js. SpatialIndex.hit reuses the same function; borrowed moving indexes need only the existing query/maxRadius contract. Preserve Structure mouse/touch tolerance 5/12 CSS px and minOpacity .5; Projects/History use 7/14 and no opacity filter, preserving their existing kind/scale eligibility. Selection state, focus semantics, editor guards and actual rendered marker geometry remain with the corresponding controllers. No new runtime module, index rebuild, or change to native folder navigation.


## Shared frame ownership (R4d1)
Each ViewportRuntime optionally owns one existing FrameClock, with injectable request/cancel functions and a draw callback. invalidate() coalesces requests, cancelFrame() cancels the queued frame, and the callback returns whether work remains. Camera-only callers do not require a clock. AtlasMap delegates to its runtime. Structure no longer owns a separate requestAnimationFrame path for projection morphs: the same runtime callback dispatches either the active morph or ordinary drawing, not both. Existing interruption, camera motion, native folder suppression, label policy, timing and transition metrics stay with the adapters. Each layer still has independent state and a demand-driven clock; no global continuous render loop or automatic redraw on camera methods. Browser observer wiring remains a separate slice.


## Shared browser viewport observation (R4d2)
The existing DOM adapter owns observeViewport, registering canvas ResizeObserver, panel hidden-attribute observation, optional layer-position observation, surface-only transitionend and reduced-motion change listeners. A single mutation observer per viewport coalesces panel/position changes; returned cleanup disconnects listeners and observers. Structure and AtlasMap share this binding while retaining their existing resize/retarget, folder, and active-layer redraw policies. Initial resize remains explicit in the binding. No extra scheduling path or rendering dependency.


## Projection transition lifecycle (R4e1)
ProjectionTransition in the existing morph.js owns prepared SceneMorph, destination scene, timing, camera ownership and frame/CPU samples. It installs borrowed moving indexes and a settled index through ViewportRuntime; advance returns whether more transition work remains. It clears active state before completion, cancellation preserves the displayed geometry, and releaseCamera relinquishes camera interpolation without stopping the geometry animation. The caller retains view/selection/folder policy, DOM updates, scheduler ownership and transition event metadata. Frame CPU measures update/draw; elapsed includes final UI updates. No new RAF loop, dependency, renderer or runtime module.


## Workspace session orchestration (R4e2)
WorkspaceSession in application/workspace.js owns the active Workspace, requested and active dataset, and existing WorkspaceSync revision/generation guard. It receives a WorkspaceClient, synthetic dataset factory and layout loader rather than importing browser storage or transport. load, execute and refresh accept only current results; commands preserve equal-revision acceptance and existing selection behavior, refresh requires a strictly newer revision and rechecks caller-provided busy guards. Obsolete refresh errors are ignored. UI callbacks execute synchronously after acceptance, preserving status, navigation and redraw ordering. main.js supplies dataset controls, status messages, editor guards, polling/focus event bindings, rendering and storage factories. No new runtime module or dependencies.


## Static module architecture gate (R5a)
`npm run check:architecture` parses static ESM import/re-export specifiers via Node 22 SourceTextModule (experimental VM flag limited to the tooling process, no evaluation or new dependency). It scans src/scripts/test JS modules, resolves local targets, detects cycles, and enforces domain → domain; application → application/domain; infrastructure → infrastructure/application/domain or Node builtins. The browser entry's static closure must not reach Node-only SQLite or external/bare specifiers. The existing canvas/presentation interoperation is intentionally not prohibited. The JSON report lists edges, entrypoint closures, tooling-only and statically unreferenced source modules, and fails on violations. CI runs both fixture tests and the real-repository check. Static reachability is not full AST symbol reachability; dynamic imports, exports, reflection, CSS/DOM and external entrypoints need separate evidence before deleting anything. No runtime application code changes.


### Contextual Structure focus
Structure always projects the forest roots. Workspace.focus selects and expands only the ancestor path and selected branch, reporting whether disclosure changed; no separate subtree-isolation state remains. Search, breadcrumbs and Focus share this operation. Existing ProjectionTransition animates new children from their visible ancestor and frames the selected node, parent and immediate children; CameraMotion handles already-open focus. Folder uses native row scrolling. The shared pointer adapter holds the first picked stable ID across the native mouse double-click, rejects cancelled gestures and never re-picks a moved marker. Manual camera input interrupts automatic motion; resize can retarget context focus. No per-frame layout or index rebuilding is introduced.


### Contextual atlas data (slice A)
Organization aggregates immutable HistoryJournal and WorkPortfolio. History has independent stable IDs, UTC ISO timestamps, title/content/kind and typed validated node/project/ticket references. Commands history-add/update/remove pass through existing revisioned command boundary. Optional explicit participantIds are distinct from ownership or assignment. Both stores share normalized history_entries/history_references/project_participants tables and row-diff logic; IndexedDB v2 adds stores without reseeding v1, SQLite creates missing tables. The API remains unchanged. atlas-query exposes Direct/Branch/All, with root-scoped results and duplicate-free entry filtering; branch history inherits owned projects and assigned tickets, not every participant as an attendee. CLI accepts JSON arrays for --participants and --references, and UTC --timestamp (defaults to current instant on add). UI remains on the existing demo path until slice B.


### Contextual atlas presentation (slices B/C)
Context queries and cached node counts are application-layer contracts. Counts use one immutable aggregate traversal of related IDs and ancestor paths, not a per-frame query or per-node scan of all records. Both projections use the same counts. The existing LayerDeck captures source geometry before changing surface transforms; one ContextAnchor DOM overlay animates with WAAPI and does not add a canvas RAF. Scope and selection remain semantic state; the anchor is a reference, never a new entity. Existing viewport cameras and projection transitions remain independent. Browser regression tests cover real history capture, filtering, anchor identity and camera preservation; screenshot inspection and physical-device measurement remain required before claiming visual conformance.


### Hybrid hierarchical packing
The Structure projection registry also exposes Cluster. Its bottom-up visible subtree territories use deterministic staggered shelf seeds, prior valid parent-relative offsets, bounded local collision adjustment, and a fallback beyond occupied bounds. Cluster returns a view-local packing snapshot; no domain changes, render-time solver or extra frame clock. The same renderer, morph, picking and pin application contracts serve both spatial views. Each spatial projection maintains separate local pins and camera memory; folder stays native/virtual. Explicit conflicting pins may overlap; visual density and actual device performance remain measured acceptance criteria.

### Orbital cross-layer affordances
Pure screen-space geometry in canvas/context-portals.js supplies orbital paths and hit tests, plus bounded portal placement around the selected anchor. One LayerPortals presentation adapter owns two reusable native buttons; renderer reserves their rectangles after existing label and toolbar layout and draws connectors in its existing frame. No domain mutation or extra animation clock. Existing AtlasController owns navigation and scope, and the same cached nodeContextCounts drives all affordances.
