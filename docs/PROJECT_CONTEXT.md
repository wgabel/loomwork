# Loomwork — product context and agent handoff

**Status:** canonical conversation-derived product context, captured 2026-12-09 (Europe/Warsaw).
**Repository:** https://github.com/wgabel/loomwork
**Demo:** https://wgabel.github.io/loomwork/
**Implementation baseline:** main commit `3a2c7eb34654e662bbc12352a850dbd1fe122bae`, including merged PR #11.
**Purpose:** preserve the user's intent, design rationale, approved interactions, implemented work, and unresolved decisions for future agents. This is a consolidated handoff, not a verbatim transcript. Read the actual source and current CI before making changes; the status snapshot below will age.

## 1. Product evolution and the actual problem

Loomwork began as a visual alternative to Jira/Octane-style work management: a Miro-like canvas with a company hierarchy, editable nodes, projects and tickets. The user subsequently clarified that the important problem is **professional context and memory**, not reproducing a conventional issue tracker.

The user's concrete needs are:

- Quickly see who is responsible for what in the user's own company and client companies.
- Remember external contacts, such as the people responsible for the user's company at a software vendor (Optimizely was the example).
- Understand who in any company participates in a given project, including contractors, vendors, partners and people outside the primary organization.
- Capture notes on different days, sometimes none, sometimes several meetings on the same day.
- Recover chronological context quickly when returning to work after days or weeks. The user currently uses Obsidian, but inconsistent filenames and a flat list of notes make timing and relationships hard to recover.
- Maintain projects and actionable tickets, with a possible intermediate step/deliverable level comparable to epics and stories in Jira/Octane. The work hierarchy is useful, but elaborate project administration is not the first priority.
- Avoid the visual and informational overload of modern business apps: large monotonous text blocks, identical rows, excessive borders/cards, repetitive metadata and busy dashboards.

**Product definition:** a zoomable atlas of professional context: who is involved, what the work is, and what happened. It should function as an external memory that makes previously recorded information recognizable without requiring users to remember its filename, folder or exact terminology.

This supersedes the earlier emphasis on building another issue tracker. Keep useful existing work-management functionality; do not make backlog administration, Kanban, dependency graphs, elaborate configuration or project analytics the default experience.

## 2. Audience and non-negotiable cognitive accessibility

The user explicitly specified that the tool is intended for autistic people and people with other disabilities, including users who may have difficulty processing dense text, retaining context or remembering relationships. Cognitive accessibility is an architectural requirement, not a special mode or an afterthought.

Do not assume all autistic or disabled users have the same capabilities or preferences. Provide adjustable density, visual stimulation and motion where useful, and accessible text/keyboard equivalents. Do not equate visual processing preference with a universal lack of ability.

### Core rules

1. **Zoom first, scroll second.** Navigate information spatially; reveal detail as users zoom. Scrolling is appropriate for reading full notes or editing long content, not for discovering the structure of the workspace.
2. **Recognition over recall.** Stable positions, names, semantic shapes, colors, dates and contextual references should help users recognize information.
3. **Context is key.** Make the current company/person/project/ticket/day evident, automatically inherit context when creating information, and preserve orientation across navigation.
4. **Contextual minimalism.** Show only what is needed at the current scale and selection. Avoid displaying all connections, metadata, actions and statistics simultaneously.
5. **Predictability.** Stable layouts, consistent controls, deterministic results; don't unexpectedly rearrange nodes or switch layers while panning.
6. **Meaningful visual differentiation.** People, companies, projects, tickets, meetings, decisions and time are different concepts and should not all look like identical rectangular database rows.
7. **Recovery.** Support clear Back/ancestor navigation, reset/undo where practical, recoverable drafts and no accidental loss of data. Do not make a user remember an earlier interaction to get back to it.
8. **Sensory comfort.** Animation explains continuity, is brief and interruptible, and respects reduced-motion preference. No decorative idle motion or continuously moving layouts.
9. **Accessibility.** Never use color alone as the only identifier or status cue. Keep text labels, shape, selection, focus indicators, accessible names, keyboard navigation and touch alternatives.
10. **Privacy.** Real professional records and meeting notes require safe persistence, export/backup and appropriate authorization before production use.

The analogy the user explicitly endorsed is Google Maps: at continental scale show broad structures; at closer scale show meaningful details; don't show every street name at every zoom level. A zoom level changes information density, not merely the size of text.

## 3. Visual language and interaction philosophy

Prefer cartography, editorial typography, scientific diagrams and visual landmarks to generic enterprise dashboard design. The user specifically dislikes flat, monotonous text blocks and rows of bordered boxes.

- People: recognizable identity, initials or optional portrait, short role/responsibility; small nodes rather than large cards.
- Organizations: territories, connected hierarchies and visually distinguishable branches; internal vs external organizations should not be confused.
- Projects: distinct roots, related work branches, simple progress indications where meaningful.
- Tickets: compact distinct marks, status visible through shape/check/outline as well as color, text on demand.
- Time: a spatial axis with recognizable day/week/month boundaries, real elapsed gaps and activity markers.
- Meetings/notes: chronological markers and small editorial fragments; full text at detail level.
- Decisions/open questions/next actions: distinct, small meaningful fragments; retain source notes intact. Manual marking or optional AI extraction is a proposal, not implemented.
- Use whitespace and relative position to communicate meaning. Avoid nesting cards, adding a border around every item, or showing long blocks of metadata at overview zoom.
- Keep existing dark restrained technical workspace palette and shared UI primitives. Use semantic tokens in `src/styles.css`; no new framework or unneeded runtime dependencies.
- Maintain quiet canvas chrome: no persistent instructional text, no large top-right control box, no separate Overview button. Compact zoom controls and contextual actions; more settings behind the workspace menu.
- Small readable labels and visual priority matter more than rendering every label; do not rely on tiny, low-contrast text.

## 4. One atlas with three vertically ordered layers

The user proposed and approved this particular continuity mechanism:

```text
Companies       Who is involved?
    ↓
Projects        What are we doing?
    ↓
History         What happened?
```

This is one conceptual workspace, not three unrelated apps. An outgoing layer compresses and moves upward while the next rises from below. Earlier layers become recognizable, clickable contextual landmarks rather than vanishing. Moving back restores the prior layer camera and selection. The user explicitly requested the vertical line/rail navigation instead of relying on large view-switch buttons.

### Implemented prototype

- Three persistent canvas surfaces share the atlas shell. This is **one logical workspace**, not literally one physical canvas buffer.
- Vertical labeled navigation rail, with a stable location, current-layer indicator, click and ArrowUp/ArrowDown/Home/End keyboard navigation.
- Companies is the first/default surface; Projects is second; History is third.
- CSS transitions compress outgoing surfaces upward and reveal incoming surfaces from below. Previous layers are represented by compact clickable landmarks. Inactive surfaces are inert.
- Independent pan/zoom and selection per layer. Camera state survives layer changes; dataset changes reset the prototype.
- Layer navigation is separate from ordinary pan/zoom so users don't leave a layer accidentally.
- Reduced-motion preference disables the layer transition.
- Projects use real workspace data when projects exist; otherwise a clearly marked, isolated example. History is still a fixed fictional example, **not a real journal**.
- Project scope is derived from selected organization ancestry/ownership/assignment; an unassigned person is not considered a contributor merely because their team is assigned.
- Top-bar breadcrumbs provide orientation and contextual navigation.

### Desired future continuity

Preserve the selected object as a context anchor while changing layers: selected company/team/person filters projects; selected project/ticket filters related history. Do not invent associations between a real project and fictional notes. Provide an obvious way to clear scope. More complete selection history and exact navigation recovery, explicit participation and note relationships are future work. Avoid reintroducing a global hairball of relationships.

Illustrative journey: select a vendor contact, move down to relevant projects, select a project, move down to its meeting history, then return to the same contact context without searching again. This is the intended experience; the full journey requires actual journal/participant links.

## 5. Companies — the foundation

### User intent

The company map is first a professional contact reference: who is this person, what do they do, why do they matter to me, and what interactions have we had? The official position alone is not enough. Example: an account manager at a vendor responsible for licensing/renewals/escalation. That example is fictional, not a real employee record.

### Implemented

- Company → department → team → person hierarchy; primary company plus independent external roots.
- External types: vendor, contractor, partner. The external company has its own departments, teams and employees. It is not a department of the primary company.
- Collaboration links separate from containment. External roots may link to primary organization/company/department/team. Dashed styling/type labels distinguish collaboration from reporting structure.
- Deterministic radial forest; external clusters initially placed in a separate band. Alternate folder/table projection uses the same IDs and animates between projections.
- Pan, wheel zoom, touch pinch, search, focus, expandable/collapsible branches and contextual inspector.
- Click opens inspector and smoothly zooms to the selected node. Single-click does not collapse/hide unrelated branches. Explicit inspector Focus or double-click reveals a branch in place, keeping its parent and other existing context; focus, breadcrumbs and search share this behavior. Folder view centers the selected row while preserving readable alignment.
- Editable name, valid parent, creation of allowed child types, external company creation and link/unlink via shared commands. Synthetic fixtures remain read-only for business edits.
- Optional work-count overlay rolls up unfinished assignments by hierarchy.
- Sidebar search and navigation supply accessible alternatives to canvas picking.

### Still needed

Actual person role/title, responsibilities, contact details, relationship to user's company, explicit account/contact role, linked interaction history and contextual search across notes. Distinguish a person record from an authenticated user. Do not add actual employee information to public demos or test fixtures.

## 6. Projects and tickets

### Intended model

Keep organization containment independent from work relationships. The preferred conceptual breakdown is:

```text
Project (overall objective)
  Step (epic, phase, or deliverable)
    Work item / ticket (story, task, bug)
```

Steps are not necessarily sequential. Ordering does not automatically imply a dependency. The user expressed interest in creating a project with steps; the exact terminology, nesting rules and project-creation UX need validation. Don't pretend steps already exist.

A person remains a single entity even if they work on ten projects. Team assignment is not evidence that every team member works on the project. Separate ownership, assignment, explicit participation, dependency and organizational membership.

### Implemented work management v1

- Immutable `WorkPortfolio` attached to the revisioned organization snapshot.
- Project has stable ID, title and owner (company/department/team).
- Ticket has stable ID, title, project, single assignee (team/person), status, dependency IDs and optional identity color.
- Statuses: todo, in-progress, done. Blocked derives from unfinished predecessors; it is advisory, not a forced transition rule.
- Dependencies validate existence, duplicates and cycles, including cross-project dependencies. Kahn DAG validation. IDs unique across organization nodes, collaborations, projects and tickets.
- Create/update projects and tickets; add/remove dependencies through the shared command/API/CLI. Contextual Work inspector can create projects, create assigned tickets, inspect and edit existing records. Project and assignee queries indexed; bounded lists/search.
- Project layer renders project roots and ticket trees with progress and status/dependency cues. Project selection fits its ticket tree; ticket selection zooms to detail. Inspector shows ownership, assigned people/teams and dependencies.
- Project/ticket identity colors can be edited in the project inspector when the dataset is writable.
- Project context filtering matches owner/assignee ancestry without falsely inferring individual participation.

### Proposed, not implemented

- Step/epic records, nested work breakdown, explicit project participants and roles, richer project creation, ticket descriptions, scheduling and real timeline.
- A contributor perspective showing all explicitly involved companies, teams and people (internal/external) for the selected project, grouped by real organization.
- A combined delivery perspective connecting project steps to responsible teams/people; selecting one highlights relevant relationships. This is a possible valuable future feature, not a reason to make the default canvas busy.
- Separate project-centric vs contributor perspectives remain an option within the atlas; the user chose vertical layer continuity as the first experiment instead of building all these views now.
- No project board/Gantt or full Jira clone is required for the immediate use case.

## 7. History / meeting notes — next major product priority

The user's most pressing missing capability is a contextual, zoomable journal. They take multiple notes on some days and none on others. A chronological map must convey time, not just filenames.

### Capture requirements

- Create a note quickly, without a required filename or mandatory title.
- Automatically record date/time with a meaningful local calendar date. Distinguish when an event happened from when its record was created/edited if necessary.
- Support multiple meetings/notes per day and empty days.
- Write unstructured text without requiring metadata forms or a tagging taxonomy.
- Inherit context from the selected project, ticket, company or person. Allow adding explicit references to multiple people and organizations. An optional @name mechanism was proposed.
- A note should be stored once and discoverable through all its links (project journal, person history, company context, general time map).
- Every saved history entry must have at least one valid node, project or task reference. All History is a view, not an attachment; creation without inherited context requires choosing an explicit reference. Do not silently attach to the root. Legacy unlinked notes and their image payloads are invalidated on database open.
- Full original note remains available. Optional extraction of decisions, questions, responsibilities and next actions must not overwrite the source or silently invent facts.
- Real notes must be distinct from example notes; never present fictional records as actual events.

### Visual requirements

- Time is a real spatial dimension. Empty days are visible as elapsed space, not necessarily full empty list rows; busy days show multiple markers.
- Month: activity patterns and dates without content overload.
- Week: significant events and chronology.
- Day: time-of-day, meeting/event titles and compact contextual fragments.
- Note: readable original text, participants, project/ticket and any explicitly marked meaningful fragments.
- Zoom/pinch and pan are primary navigation. Provide buttons/keyboard for accessibility. Scrolling full text at close zoom is fine.
- Stable chronology and familiar positions; avoid relaying out all history on every addition.
- Do not use a monotonous series of large cards. Use editorial typography, meaningful symbols and date spacing.
- Later, context recovery could show decisions and unresolved questions without requiring re-reading every meeting transcript.

### Current implementation boundary

History is a **read-only fictional December 2026 timeline** with date spacing, multiple same-day entries, zoom-dependent detail and selectable notes. It is provided only to validate spatial navigation. No real note domain, capture UI, persistence, note editing, project/person/ticket links, transcription, or privacy-ready backup/export is implemented. Do not add more fictional data in place of building actual note functionality.

## 8. Breadcrumbs, colors and quiet chrome — approved and implemented

The user requested breadcrumbs in the top bar, color coded from the actual entities, and removal of the Overview button, canvas help text and large top-right controls.

- Breadcrumbs are clickable ancestors/context markers across Companies, organization ancestors, Projects, selected project/ticket, History and note context.
- Companies crumb replaces Overview; Projects crumb clears project scope. Text stays readable; color dots/underlines are accents rather than the only meaning.
- Entity colors live on actual company/department/team/person/project/ticket records, not in a separate navigation-color table.
- Optional validated six-digit hex color; explicit override or inherit default. User edits in entity inspector and may reset to default. Shared set-color command persists via existing adapters/CLI.
- Deterministic branch palette centralized in `src/presentation/entity-colors.js`. Organization descendants inherit customized ancestor colors; tickets inherit project color unless overridden. Graph and breadcrumbs use the same resolved palette.
- Status must remain independent of identity colors. Use shape, outline/check and status text.
- Layer labels (Companies/Projects/History) are currently fixed navigation concepts. No separate editable Space entity is modeled; don't imply layer colors can already be edited.
- Layout/expand/collapse/work overlay controls moved into workspace menu. Zoom controls made smaller, with larger touch targets. Do not reintroduce the removed top-right control block or visible help text without a specific user request.
- Navigation and inspector panels can be closed; responsive mobile overlays are mutually exclusive.

## 9. Animation and consistent click-to-focus

The user specifically asked that company node clicks animate exactly like project item clicks.

- Shared `CameraMotion` tween: 320 ms smoothstep interpolation, logarithmic zoom interpolation, retarget from displayed camera on rapid selection.
- Project node zoom fits its ticket subtree; ticket zoom centers at detail scale.
- Company/department/team/person zoom centers selected node with appropriate detail scale, without changing hierarchy/collapse state. Table rows remain left-aligned.
- Click selection updates inspector/breadcrumbs; camera motion is not a domain action.
- Manual pan/zoom cancels automatic camera motion; resize can retarget ongoing focus. Reduced motion settles immediately.
- Explicit Focus and double-click preserve the forest and frame the selected node, parent and direct children; search and ancestor breadcrumbs use the same path-opening operation. Existing expanded branches use camera motion alone, and new children enter using the existing projection morph.
- Projection/expand/collapse morphs use the existing 450 ms SceneMorph path. Stable IDs, entering/exiting geometry, interruptible animation, current-geometry hit testing and target eligibility. No domain mutation or full spatial grid rebuild each frame.
- Preserve one frame scheduling path per map; animate only when required. Do not introduce continuous idle rendering, unnecessary JS animation libraries or duplicate camera code.

## 10. Manual company map arrangement — most recent implemented slice

The user liked the company canvas but wanted to rearrange nodes. The approved hybrid is automatic layout plus manual visual positioning. **Visual placement is not organizational reparenting.**

| Gesture / action | Behavior |
| --- | --- |
| Click a node | Select, inspect, animated zoom |
| Drag a node | Move the branch, including descendants |
| Shift + drag a node | Move only that node |
| Drag empty space | Pan |
| Touch hold, then drag | Move branch |
| Immediate touch movement | Pan |
| Two-finger gesture | Pinch; cancel pending drag preview |
| Escape / canceled pointer | Discard preview |
| Pin / Unpin | Preserve or release manual placement |
| Reset branch layout | Clear branch and hidden-descendant pins |
| Reset canvas placement | Restore automatic placement for whole dataset |

- Completed drag automatically creates a pin; small pin marker identifies manual placement.
- Collapsible Canvas placement inspector section includes pin/unpin, reset branch, accessible directional nudges and a node-only checkbox. No new permanent canvas toolbar.
- Parent-relative branch anchors and independent self offsets stored in `LayoutPreferences`. Child pins follow their parent branch. Hidden descendants inherit branch translations and retain nested pins after collapse/expand.
- Radial projection applies overrides parent-before-child to automatic geometry; edges/bounds updated. Folder rows remain automatic and ignore radial preferences.
- Focused subtree root is centered by its projection; reposition it from parent/overview.
- Browser-local, per-dataset versioned layout storage; persistent across reloads, independent of domain records/revisions. Not synchronized across browsers, devices or CLI. Synthetic datasets allow local visual preferences without mutating synthetic business records.
- Reparenting invalidates an old placement. No organization API mutation during visual drag.
- Bounded collision adjustment on drop tries nearby free positions, does not move unrelated/pinned neighbors, and never starts a continuous force simulation. Dense locations may still overlap; this is not a global packing solver.
- Static index for fixed nodes plus moving subset during preview; one full projection/index rebuild at commit, not on every pointer event.
- Other layout ideas discussed: rotate a branch around its parent; top-down tree; horizontal tree; clustered territories; unrestricted positioning. These were alternatives, not all approved for immediate implementation. Rotation and additional automatic layout algorithms are not implemented.
- No complete undo/redo stack for layout yet; reset/unpin/cancel are available. Consider undo and persistence portability if user testing shows need.

## 11. Engineering contracts and implementation map

Read `AGENTS.md`, `docs/architecture.md`, `docs/roadmap.md`, `docs/design/DESIGN.md` and relevant design docs. For UI/motion work read `.agents/skills/loomwork-design/SKILL.md` and its routed skills. These are reviewed text-only adapters of pinned design guidance, not executable upstream tooling.

### Current stack and separation

- Dependency-free JavaScript ES modules, Node.js 22, browser Canvas2D and ordinary DOM controls. No runtime framework. Playwright pinned for CI/browser tests only.
- Domain: `src/domain/organization.js`, `work.js`, `entity-color.js`. Validated immutable records and domain relationships.
- Application: `src/application/commands.js`, `work-commands.js`, `workspace.js`, `entity-inspector.js`, `work-query.js`, `atlas-query.js`, `layout-preferences.js`, `organization-client.js`.
- Infrastructure: `src/infrastructure/browser-workspace.js`, `demo.js`, `history-example.js`, `layout-storage.js`.
- Canvas: `layout.js`, `projections.js`, `morph.js`, `spatial.js`, `picking.js`, `camera.js`, `camera-motion.js`, `organization-focus.js`, `interaction.js`, `renderer.js`, `labels.js`, `relationships.js`, `manual-layout.js`; project/history adapters `atlas-layout.js`, `atlas-map.js`, `atlas-renderer.js`, `atlas-focus.js`.
- Presentation: `src/presentation/atlas-controller.js`, `layer-deck.js`, `breadcrumbs.js`, `inspector.js`, `work-section.js`, `panels.js`, `dom.js`, `entity-colors.js`, `color-editor.js`, `theme.js`. Composition in `src/main.js`, shell in `index.html`, tokens/styles in `src/styles.css`.
- API and CLI: `scripts/serve.mjs`, `scripts/cli.mjs`; build: `scripts/build-pages.mjs`; unit tests under `test/`, browser regression/benchmark in `scripts/browser-benchmark.mjs`.

### Rules

- Business operations use shared command/query contracts and equivalent CLI/API behavior. UI is a replaceable adapter, not the domain. No duplicate domain validation inside rendering.
- Keep stable opaque IDs. Do not confuse business hierarchy with spatial layout, project assignment or collaboration.
- Existing revisioned API rejects stale revisions and invalid commands; local server persists JSON atomically. Older snapshots missing optional work/relationships/color fields remain compatible.
- Projection and camera work must scale to thousands of nodes. No DOM element per canvas node, no full layout recomputation on pan/zoom, no per-frame domain mutation. Use deterministic geometry, culling, spatial queries, bounded labels/search and reusable buffers.
- Preserve inspector drafts when hiding/showing panels; confirm before discarding unrelated edits. Renderers must not treat hidden entities as authorization.
- Prefer small reviewable implementation slices, reusable components, code quality, explicit contracts and tests. Do not add a framework merely for a visual change.
- Public GitHub Pages demo uses browser-local adapter with the same validation, not the local API; no actual credentials or professional data in public fixtures. Local JSON server is unauthenticated loopback prototype, not a production service. Real authenticated, tenant-aware storage, audit, backup/export and permissions are future work.
- Layout preferences are personal presentation state and don't participate in business API revisions.

### Running and testing

```sh
npm start
# http://localhost:4173
npm test
npm run benchmark
npm run build:pages
npm install --no-save --package-lock=false playwright@1.51.1
npx playwright install chromium
npm run benchmark:browser
```

Use real CI logs to diagnose failures; user has previously encountered repeated PR/deployment errors. Do not claim tests passed without evidence. CI uses Node 22 on Ubuntu 24.04, unit tests, node benchmark, Pages build, syntax check, Chromium browser tests and screenshot artifacts. Browser tests include 10,513 nodes, view morphs, collapse/expand, draft safety, CLI sync, real clicks, navigation/zoom restoration, reduced motion, mobile viewport/pinch simulation, colors and manual drag persistence. Headless results are not physical-device testing or manual visual verification.

CLI examples (local server required):

```sh
npm run cli -- list
npm run cli -- add --kind person --parent d-0-t-0 --name "Example person"
npm run cli -- rename --id ENTITY --name "New name"
npm run cli -- move --id ENTITY --parent d-1-t-0
npm run cli -- add --kind company --organization-type vendor --name "Example supplier"
npm run cli -- link --external EXTERNAL_ID --internal d-0-t-0
npm run cli -- unlink --id LINK_ID
npm run cli -- project-add --title "Migration" --owner d-0
npm run cli -- work-add --title "Review API" --project PROJECT_ID --assignee d-0-t-0
npm run cli -- work-update --id ITEM_ID --status in-progress
npm run cli -- dependency-add --id ITEM_ID --dependency PREDECESSOR_ID
npm run cli -- dependency-remove --id ITEM_ID --dependency PREDECESSOR_ID
npm run cli -- set-color --id ENTITY_ID --color "#7398d1"
npm run cli -- set-color --id ENTITY_ID --color inherit
```

### Deployment caution

GitHub Pages workflow only triggers for relevant runtime paths on main, or manual dispatch. Docs-only changes must not deploy. A previous Pages failure found zero artifacts despite a successful upload, and rerunning then found duplicate default-named artifacts. Existing workflow uses unique run-ID/run-attempt artifact names, `actions: read`, an availability check, and explicit deploy artifact name. Preserve this fix. Do not confuse CI passing with Pages successfully deploying.

## 12. Implementation history and evidence

All PRs below are in https://github.com/wgabel/loomwork/pulls. This describes the observed baseline, not a guarantee of later branch status.

| PR / phase | Outcome |
| --- | --- |
| #1 | Foundation, hierarchy, radial/folder projections, commands/API/CLI, synthetic demos, initial Pages deployment |
| #2 | Animated branch expansion/collapse and interruptible scene morphs |
| #3–4 | Project-authored design skills/documentation, responsive shell, panel navigation, draft safety and screenshot CI |
| #5 | Pinch, live picking during transitions, label density/packing and interaction improvements |
| #6 | External organizations, separate collaboration links, organization forest |
| #7 | Projects, work items, assignments, dependency validation, work overlay |
| #8 | Vertical atlas navigation, project and fictional history maps, contextual landmarks |
| #9 | Quiet canvas, editable identity colors, top-bar breadcrumbs, project click-to-zoom |
| #10 | Shared camera animation for company/project clicks |
| #11 | Manual radial branch and node placement, pinning, reset, local persistence, bounded collision avoidance |

At capture, PR #11 is merged and its PR CI run `48183473848` completed successfully. Main is `3a2c7eb34654e662bbc12352a850dbd1fe122bae`. Main CI `48183890367` and Pages deployment `48183890339` were still in progress at the time checked; verify their current state before claiming deployment. The PR test evidence does not establish that the visual result has been manually reviewed or tested on a physical touchscreen.

## 13. Recommended next steps

The user has repeatedly emphasized context, visual recognition and low information density. Use the latest user request to choose work; don't blindly continue an old roadmap.

1. **Validate the current interaction prototype.** Check actual desktop and touch behavior, manual placement, zoom, breadcrumbs, rail and layer transitions; correct specific user-reported issues. Verify CI/deploy and inspect actual rendered results when possible.
2. **Real professional contact details.** Add concise responsibilities, role and relationship context; link to future interaction history.
3. **Real meeting journal.** Add a validated note/event model and shared capture/query commands, optional titles, timestamps and local-date handling, context inheritance and explicit person/project/ticket links. Support safe local persistence and export; use actual notes instead of the fictional timeline when available.
4. **Time map semantic zoom.** Extend the prototype into month/week/day/note navigation with real gaps, multi-event days, readable full note and manageable labels. Keep raw note accessible and avoid mandatory tagging.
5. **Context recovery and search.** Retrieve related notes from person/company/project/ticket/day; clear scope, preserve navigation history/cameras, distinguish actual participant links from inferred assignment ancestry.
6. **Project steps and explicit contributors.** Add the agreed work breakdown with careful validation and migration. Visualize responsibility across organizations without implying all team members are individually involved. Confirm exact UX before adding more views.
7. **Production readiness.** Real privacy/security model, robust storage, migration, backups/export, authorization and multi-user collaboration. Do not entrust actual client data to current prototype.

### Acceptance questions for any new feature

- Can a user understand where they are and return without remembering a filename or path?
- Is it clear who, what and when the information relates to?
- Does zoom reveal meaning rather than simply magnify a cluttered interface?
- Does the change preserve stable landmarks, camera/selection and accessible alternatives?
- Are actions contextual and information visually distinguishable without relying solely on color?
- Does the feature reduce cognitive load rather than introducing another settings-heavy database screen?
- Is the implementation reusable and testable without the GUI? Are visual preferences separate from business data?
- Are the implementation status, CI results and remaining limitations reported accurately?

**Guiding principle:** Never make a user remember something in order to find something they have already recorded.

## Agent tooling update

The user subsequently requested Find Skills, Superpowers, Claude-Mem and Impeccable for all future project agents. The repository vendors upstream skill packages for Find Skills, Superpowers and Impeccable, with pinned versions and explicit routing in AGENTS.md. Claude-Mem requires actual host installation and user setup; use the repository session handoff as the portable memory baseline. See docs/AGENT_SKILLS.md and docs/agent-skill-sources.json. Do not treat host memory or hooks as activated until verified.


### 2026-12-09 user-directed folder/atlas consistency

Folder mode must behave as a native hierarchical table, not a pannable canvas: vertical wheel/touch scroll, no canvas zoom, compact/normal/comfortable density, fixed header, selection without camera movement, existing expansion and explicit inspector. Keep the morph between radial and folder projections and independent viewport state. The user also requested unifying the code and behavior of all three atlas layers. Shared interaction runtime and one contextual action component should be used wherever possible; Companies, Projects and History keep distinct meaningful geometry. Do not create a new domain store, infer unsupported actions or make example history writable. See [canvas-first roadmap](design/CANVAS_FIRST_ROADMAP.md).


### 2026-12-09 — arbitrary untyped Structure and POC reset

User: do not call the nodes departments; they can model anything, e.g. Bike → Wheel 1 → Rubber → Screw 1, Screw 2, and Wheel 2. No predefined meaning, no fixed depth. Rename Companies to Structure. User explicitly stated backwards compatibility is unnecessary in this POC. Use one untyped node schema, no legacy kinds, no migration, fresh demo/storage keys, no compatibility aliases. Do not delete old files or storage. Work ownership/assignment is allowed on every node. Structural root boundary and separate links remain until separately changed. Use shared renderers, commands and inspector; structure/position is derived. Historical passages about fixed node roles are superseded by this decision.


### 2026-12-09 — local laptop and Pages storage

User approved implementing database persistence and explicitly requires both local laptop operation and GitHub Pages. SQLite is the local authoritative database, accessed by the existing localhost API and CLI. Pages uses IndexedDB without any server or runtime package. Use the same domain commands, revisioned snapshots and row mapping; do not duplicate business rules. POC old data need not be migrated; do not delete it. Separate editions are not automatically synchronized. Keep personal data out of the repo/public fixtures. Add manual export/import/backups as a follow-up; History is still example data.


### Approved contextual atlas direction — 2026-12-09
Keep Structure containment, project ownership/participation and history references distinct. Projects have one owner and optional explicit participants; journal records are independent and may explicitly reference multiple Structure nodes, projects and tickets, or none. Direct = exact entity, Branch = descendants and relevant owned/assigned work, All = entire forest. Primary root selection does not mean All. Project references do not imply that every participant attended a meeting. Preserve a recognizable node/project/ticket as the visual anchor between layers; add progressive, interactive counts in Structure rather than project/note children. See the [implementation plan](superpowers/plans/2026-12-09-contextual-atlas.md). Slice A introduces persistent domain/storage/CLI and context queries; UI capture/filtering, moving anchors and indicators are separate follow-ups. No fictional history may masquerade as real data.


### Contextual atlas implementation — PR #46
Real Projects and History use Direct/Branch/All filtering. Entering History directly from Structure uses that node, not an old project selection. Entering from a selected project/ticket uses its identity; new entries suggest that reference, and support additional explicit references. The writable workspace has no fictional fallback. Read-only synthetic demos keep separately marked examples. A single screen-space anchor borrows the selected node's actual marker position and animates to the upper-left context dock under the existing landmarks; the return path restores the earlier camera without refocusing the same entity. Structure displays related project/history presence shapes and semantic counts, and the selected node's shared toolbar opens the corresponding contextual layer. Counts match default scope and deduplicate references; folder rows expose the same counts. No new containment or duplicate records.


### Cluster layout
User approved hybrid hierarchical packing as an alternative to Radial. Add Cluster alongside Radial and Folder, favor compact siblings and separated branches, preserve unaffected positions when space permits, reuse shared renderer, manual placement, camera, label and motion contracts. Cluster and Radial use independent local placement preferences. Default remains Radial. Details: [Cluster projection](design/CLUSTER_PROJECTION.md).

### Orbital layer context
User approved orbital indicators and cross-layer portals (options 1 and 6). Replace abstract presence marks with fixed-angle mint/gold arcs. Selected Structure node reveals up to two temporary, count-bearing Projects/History portal controls, using current contextual scope and the existing layer transitions. These are navigation affordances, never actual nodes or ownership relationships. Keep layout stable and fall back to toolbar when crowded.


### Exclusive sibling territories (PR #64)
User reported two expanded neighboring families visually intermingling despite no marker overlap. New Structure disclosure invariant: an expanded parent and its immediate visible children have an exclusive, invisible local island. Unrelated families/markers may not invade a newly disclosed island, even in empty space between siblings. Nested ancestor-related context is allowed; do not reserve entire recursive subtrees as one giant solid island. Prefer moving directly obstructing branches rigidly, preserving pins, unrelated landmarks and symmetry. If fixed obstacles require it, move the expanding unpinned branch along its incoming axis as a fallback; if no bounded feasible placement is found, keep ordinary toggle/focus disclosure closed and explain how to recover. All accepted displacement uses existing endpoint PD. See [sibling territories](design/SIBLING_TERRITORIES.md) for precise implementation scope and limitations.


## 2026-12-10 — Approved visual memory extension

The user approved the information-economy exploration redesign and future rich notes/todos direction. The durable requirements, decisions and implementation sequence are in [Visual memory roadmap](design/VISUAL_MEMORY_ROADMAP.md). In particular: do not repeat entity names/types or generic headings; communicate meaningful aspects visually; paste multiple screenshots inline and persist their bytes in the database; link one todo across multiple chronological notes; expose notes and todos as contextual Structure markers and real visual summaries. Read that document before implementing these features.
