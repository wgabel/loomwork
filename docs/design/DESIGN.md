# Loomwork — design direction v0.1

Status: proposed baseline for implementation and browser verification, not a claim that the current UI conforms.

## Product and audience

Loomwork is a visual operations workspace for people who coordinate teams, departments, external partners and work. A user should be able to locate responsibility, inspect context, act, and return to the larger picture without losing orientation. It is not a marketing dashboard or a folder browser with a graph bolted on.

## Experience

- **Canvas first.** The workspace is the primary surface. Navigation, search, view selection, and contextual properties support it instead of competing with it.
- **Continuity.** Stable entities remain recognizable as projections morph. Expand/collapse, focus and view changes make the hierarchy legible, with reduced-motion support.
- **Direct action.** Select an entity to inspect; create, edit and move via shared commands. Never make a separate UI-only business operation.
- **Progressive detail.** At overview zoom show organization boundaries and clusters; zoom to show teams, people and tasks. No DOM element per canvas entity.
- **Readable and restrained.** Use a compact, dark technical workspace with neutral panels, clear hierarchy and restrained blue selection; not generic glass, gradients, nested cards or dashboard KPI tiles. Keep node colors meaningful and do not rely on color alone.

## Shell

Desktop: 48–56 px workspace bar, collapsible 224–256 px navigation rail, flexible canvas, 300–340 px contextual inspector. Navigation/search on left, properties/actions right. Canvas controls belong to the canvas; move demo dataset tooling into a separate development menu. Avoid changing the user's zoom/pan unexpectedly when opening inspector. Tablet: one docked or overlay panel at a time as space demands. Phone: canvas fills available area; one dismissible inspector sheet and a separate search/navigation surface. Do not simultaneously reserve desktop-width rails on phones.

## Components and states

Buttons, inputs, labels, search results, menus, rows, status feedback and inspector sections use shared primitives. Primary action per active operation; secondary actions quiet; destructive actions explicit with undo/confirmation as applicable. Maintain focus, labels, visible selection, loading, read-only, empty, error, conflict and success states. Use plain sentence-case text. Keep immutable identifiers under advanced details rather than primary workflow.

## Future external organizations

Render a forest of separate organization clusters, distinct internal and external root styling plus text/type indication. Contract/collaboration edges must be visually distinct from containment edges. Folder projection exposes separate root rows. This is design guidance, not a domain implementation.

## Design references

Use Linear for compact operational clarity, Figma for canvas/inspector hierarchy and Miro for spatial navigation as qualitative benchmarks, not visual templates. See design-tokens.md, motion-system.md, interaction-patterns.md, canvas-ux.md and accessibility.md. Pin third-party references in skill-sources.json; no runtime dependency.

## First implementation slice

The shell uses a 54 px desktop header, 244 px navigation and 320 px inspector; both can be hidden. At 900 px and below, panels overlay rather than resize the canvas, and are mutually exclusive. On phones the inspector is a bottom sheet and navigation occupies the workspace. The dataset selector is in workspace settings. Native confirmations protect unsaved edits; closing a panel keeps its draft. No full canvas interaction rewrite is part of this slice. CI captures desktop and phone screenshots and checks responsive geometry, Escape focus restoration, CLI sync and draft protection; physical-device verification remains separate.

## Multi-company implementation

Overview renders the primary tree at its existing origin and external roots in a separated right-hand band with smaller gold roots, dashed outlines, type labels and dashed collaboration edges. External roots are first-class entities, not children of the primary company. Organization navigation and inspector actions expose create/link/unlink; folder mode lists independent root rows. Optional external-company demo shows the pattern without modifying existing stored workspaces. Cluster placement is deterministic but not yet manually rearrangeable.

## Work management

Keep work contextual: an expandable Work section in the shared inspector lists owned projects and assigned work; project owners can inspect all their project items. The primary root offers workspace-wide projects. Work item details expose explicit status text, project and assignee path, blocked state and predecessor controls. Use batched rows and lazily materialized task editors, bounded search for assignees/dependencies, existing form and status patterns. A switchable Work overlay adds open counts to existing graph labels without changing layout or entity identity. Task-centric projections and dependency visualization will be separate slices.


## Cognitive accessibility and spatial continuity (new product direction)

Loomwork is a professional memory atlas for users including autistic people and people with cognitive disabilities. Recognition over recall, predictable context, calm visual density and adjustable motion are architectural requirements. Zoom first, scroll second: each layer uses semantic detail thresholds and a stable spatial coordinate system; scrolling is appropriate for reading original text, not discovering where information lives. Avoid identical card grids, metadata walls and decorative chrome. Prefer visual landmarks, meaningful shapes, date spacing, short labels, consistent location and explicit context. A single workspace contains vertically ordered Companies → Projects → History. The rail and compressed previous-layer landmarks are stable, keyboard-accessible navigation; ordinary pan/zoom must not unexpectedly change layers. Preserve cameras and selection when moving back. Keep inactive surfaces out of the interaction and accessibility tree. Motion is short, interruptible, and respects reduced-motion preference. The first prototype uses actual projects when available (otherwise a clearly marked example), project/ticket nodes and a separately marked fictional history. Do not infer personal participation from team assignment, or attribute example notes to real projects.

## Quiet canvas and contextual breadcrumbs

The top bar carries a single color-accented clickable breadcrumb trail across Companies, organization ancestors, Projects, project/ticket, History and note context. The Companies crumb replaces the separate Overview button; the Projects crumb clears project scope. Names remain readable independent of color. No visible canvas help text, hierarchy-control box or redundant organization heading; display controls live in workspace settings. Zoom controls are compact with accessible labels and larger touch targets. Clicking a project fits its ticket tree; clicking a ticket centers it at detail zoom via a short interruptible camera animation. Reduce motion settles immediately. User identity colors are edited on the actual company/department/team/person/project/ticket inspector and saved through the shared command. Fictional notes and synthetic datasets remain read-only. Layer labels are navigation concepts, not editable domain spaces; a separate space entity is not yet modeled.

## Consistent click-to-focus

Clicking a company, department, team or person selects it and animates the camera to its location, using the same focus tween as the Projects layer. Clicking does not hide other nodes or change collapse state. The explicit Focus inspector action and double-click still isolate a subtree. Zoomed-out people remain discoverable by zoom/search. The folder projection settles into a native virtualized scrolling treegrid; row selection never changes camera zoom. Spatial-to-folder transitions retain shared node IDs and folder row positions. Direct manipulation overrides automatic focus; reduced motion avoids animated travel.

## Personal company map placement

Drag a node in the radial organization map to translate its visible branch; Shift-drag translates only the selected node. Touch users hold a node briefly then drag, while immediate one-finger motion pans and two fingers pinch. A completed drag pins the placement; a small pin mark identifies it. The collapsed Canvas placement inspector section provides Pin/Unpin, Reset branch layout and keyboard-accessible directional movement, including a node-only option. Workspace settings can reset the whole map. No extra permanent canvas chrome. Pin anchors are parent-relative and independent of organizational membership; child pins travel with the parent branch. A focused subtree's root is centered by its projection, so rearrange it from its parent or overview. Drop collision avoidance checks nearby fixed nodes and tries bounded alternative translations; it never rearranges unrelated branches or runs a force simulation. Dense layouts and future changes may still require manual adjustments.


## Native folder view and shared atlas interaction

The user explicitly chose a table rather than a second pannable map. The settled Companies folder view is a native vertical scroll region with a fixed column header, hierarchical indentation, explicit disclosure controls and a virtualized row window. Compact/normal/comfortable row heights are 28/36/44 CSS px (comfortable is the default for coarse pointers). Wheel and touch drag scroll the table; canvas pan, zoom and fit are unavailable. Native browser page zoom remains available. Selection uses the same workspace state and guarded actions; keyboard arrows/Home/End/PageUp/PageDown navigate rows, Left/Right collapse/expand, Enter opens the explicit inspector. No automatic inspector opening.

The existing canvas morph animates the same stable IDs into folder row coordinates, then hands off to the native table. On return, animate from actual table scroll coordinates to the previously saved radial camera. Retain the table scroll when selection is unchanged; reveal a newly selected entity if necessary. Explicit scope changes invalidate a saved radial pose. Expansion inside the settled table is immediate and does not run an expensive canvas animation. The rail stays visible in a reserved strip; narrow tables omit secondary columns, retaining their context in accessible names. Use one shared contextual toolbar docked in the table footer.

All three atlas layers share viewport runtime, frame coalescing, controls, pointer adapter and focus tween. Their scene adapters still define different geometry: spatial organization, projects/tickets and chronological history. Ordinary spatial clicks select and focus (History now does too); explicit actions open the existing inspector. One contextual toolbar moves between active surfaces. Projects/tickets expose Color only when their existing editor permits it, and More; example History exposes More only. Do not invent Add, edit or hierarchy operations for unsupported entity types. Direct project/ticket work editing and real journal editing remain separate roadmap work.


### Bounded collaboration target selection
The collaboration inspector uses the existing native parent-search interaction: a labeled search field and native select with at most 30 options, including the current eligible selection even if it is outside the search. Full hierarchy labels disambiguate names; the explicit Link to node button remains the only commit action. Keep read-only and pending controls disabled. Do not materialize all eligible nodes in the DOM.


### Cluster spatial projection
Optional Cluster (workspace settings → Structure display → Layout) groups nearby siblings and separates independent subtree territories by negative space rather than global depth rings. Preserve the current visual language and shared semantic labels. Keep unaffected valid territories stationary on expansion; animate geometry using the existing SceneMorph. Pins are scoped to the current spatial projection; switching views keeps the other view's preferences. Folder remains a native scrolling treegrid. No permanent cluster outlines, settings panel or continuous force simulation. See [Cluster projection](CLUSTER_PROJECTION.md).


## Approved 2026-12-10 refinement

[Visual memory roadmap](VISUAL_MEMORY_ROADMAP.md) supersedes older inspector, repeated title/type and ratio-ring examples in this design baseline. Selection is for acting, exploration for understanding; nonredundant visuals, real data and predictable semantic slots. Rich notes with database-backed screenshots and shared todos will contribute to this same exploration surface.


## Manuscript note editor (approved 2026-12-16)
One document-first editor for Structure capture and History create/update, in the existing 40% docked panel (48% vertical mobile). Editable title; derive absent title from the first nonblank line or screenshot fallback. Exactly one native contenteditable body and one title input form the writing surface; stored text runs never become separate UI fields. Screenshots are atomic inline content at the caret, with compact optional description/removal actions. Preserve literal text, paragraph breaks, image identity and order; never persist pasted HTML. A quiet Insert screenshot action retains PNG paste/file input, original-view, alt text and removal. Date, kind and typed linked entities read as editorial footnotes. A single animated Details disclosure exposes date/type, bounded unified reference search and removal only on demand; the document and draft stay mounted. One Save action; existing Back/Escape handles cancellation and draft confirmation. New capture defaults to current time at save and its initiating reference (or no reference for All); explicit timestamps and stored metadata survive edits. Preserve image bytes, text order, revision guards, read-only rules and headless commands. No new editor host, form lifecycle or schema.


## Shared canvas context menu (2026-12-16)
One CanvasContextMenu on the persistent canvas, routed by active layer and hit-tested entity without selecting on open. Empty Structure creates a root; Projects creates a project; History creates a note. Node actions reuse contextual availability and existing editors. Structure pin/unpin is explicit in the menu (no immediate right-click mutation); touch node holds still initiate layout dragging. Project/task note creation retains the explicit typed reference when navigating to History. Note deletion requires confirmation and uses history-remove. Read-only examples expose no mutations. Same popover positioning, motion, dismissal, keyboard and touch gesture adapter across layers; no additional menu DOM or business-command path.


## Canvas action cleanup (2026-12-16)
Projects and History no longer have standalone top-left creation buttons. Use the existing shared canvas context menu (right-click, touch hold, or Shift+F10; clear selection for background keyboard actions). Passive scope labels and the contextual navigation anchor remain for orientation. Cancelling creation restores focus via the existing docked panel's canvas focus contract, not a removed header control.

### History note identity tags (2026-12-16)
The approved note layout supersedes the earlier left-side context labels: time left of the chronological marker, slightly larger note glyph, bold title and preview to its right, then compact rounded identity tags beneath the text. Tags reuse actual entity colors and silhouettes, link only explicit references, and retain full paths in the reader and navigation. The existing dark theme, chronological coordinates, scope filtering, and navigation lifecycle remain unchanged. At distant zoom reduce tags to glyphs or hide them; bound long names and multiple links within the calendar lane.

### Compact Projects view (2026-12-16)
Approved History-inspired design: a compact vertical ownership tree with colored structure pills, project blocks with bold titles and task completion bars, and contained task rows. Use actual containment only; no extra level or detached task graph. Chevron disclosure is presentation state, preserves project/task IDs and total counts, and uses the existing projection transition. Right-click remains the shared action surface; no ellipsis menu or new task mutation. Task search reveals its owning block. The dark theme and shared editors remain.

Selecting a canvas node keeps the canvas clear. The shared context menu holds the available actions for the hit entity, with icons and dividers separating navigation, editing and placement, creation, and deletion. The existing editor and Explore summary open only when requested. A hold and release on a draggable Structure node opens its menu, while moving after the hold drags the node. Folder rows reuse the menu through right-click or Shift+F10.

Explore temporarily replaces the layer navigation. The summary fills the remaining width beside the selected marker on desktop and below it on mobile, with 8px outer gutters. Tap the canvas outside the summary or press Escape to restore navigation and the previous camera position.

## Structure layer links

Only the explicitly selected parent shows Projects and Notes links. A dashed connector leads to a dashed circle in the layer color with a centered count and a name underneath. Their positions, label disclosure, collision handling, drag, pin and branch transitions follow the same rules as other children. Activating a link opens the corresponding layer for its parent. The parent menu provides keyboard access even when a branch is collapsed. Derived links have no independent content to rename or delete. Folder rows retain their inline counts.

Structure nodes with related work show the original upper-left Projects arc and lower-right Notes arc before and after selection. Each arc opens its layer with the same scope as the matching dashed link.

## Touch branch disclosure

In Structure, double-tap a node to open and frame its branch. Hold a branch still and release to choose Expand or Collapse. Moving after the hold still drags the branch.
