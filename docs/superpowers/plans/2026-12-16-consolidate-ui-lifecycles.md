# Consolidate Loomwork UI behavior — reuse, not redo

**Baseline:** main `ffe0a55be7232b1f45a2e80152c876bad8d5511d` (merged #105, CI 49780724647 and Pages 49780724746 succeeded). **Status:** source-based follow-up audit and proposed implementation sequence, not a completed runtime refactor.

## Problem

The user observed that the same operation can look and behave differently depending on where it starts. The previous note-capture changes fixed one entry point (Structure → Create note) while leaving History capture/edit in the floating toolbar. This is a symptom of fragmented presentation ownership, not a missing note feature or a deployment failure. The project already explicitly requires reuse in AGENTS.md and had identified editor and viewport duplication in the December 9 audit. The fix is to consolidate the existing implementation, not create another parallel UI.

The intended architecture is one physical canvas, one active editor host, one operation lifecycle, shared commands/forms, and context-specific layout and content. Context and stable identity are retained. The fact that two entry points use the same domain command or low-level textarea does not justify separate UI lifecycles.

## Evidence at the pinned baseline

| Priority | Observed ownership and divergence | Disposition |
|---|---|---|
| P0 | `main.js:152–207` routes Structure note capture to `NoteCapturePanel`; `atlas-controller.js:70–141,339–382,535–542` handles task panel and History via different open/close/creation flows. `styles.css:513–540,546–569` contains two independently implemented non-overlapping splits with different desktop widths and responsive policies. | Generalize the existing real sibling pane; route task/note editing and capture through it. Delete replaced task-specific pane geometry and floating note routing. |
| P0 | `history-editor.js:14–75,77–105` implements two forms and independently constructs history commands and registers draft/submit behavior. Both already reuse `noteBlockEditor`, `NoteDraft`, media lifetime, and the same history domain. | Extend one note form with optional progressive metadata, an initial context reference and an explicit create/edit mode; use one submit builder and lifecycle. |
| P1 | `inspector.js:12,20–35,54–69`, `atlas-controller.js:35,88–141,339–382,517–564`, `canvas-root-menu.js:9,50` instantiate EditorSession and coordinate guard, focus, form borrowing, release, save feedback and selection separately. `main.js:155–169, executeCommand, canChangeLayer` branches on editor ownership. | Keep EditorSession's tested command/revision semantics. Give one coordinator responsibility for the currently active contextual edit and navigation protection; avoid a second session abstraction. Root-name menu is genuinely a small context menu, not a full editor pane. |
| P1 | `work-section.js:26–46` and `atlas-controller.js:529–556` already reuse `projectEditor` and `taskEditor` from `work-editor.js`. However, owner/participants/assignee affordances and container/navigation behavior differ by source. | Reuse existing forms; allow the initial context to set defaults, not duplicate editors or silently change capabilities. Keep intentional differences such as creation vs update and read-only state. |
| P1 | `main.js:46–65,308–331,632–647,685–720` and `canvas/atlas-map.js:15–49,128–152` each bind gesture/resize/draw/selection/focus orchestration. Two AtlasMap instances plus the Structure adapter have separate viewport runtimes despite using the same physical canvas. Existing Camera, ViewportRuntime, FrameClock, bindCanvas, layer morph and label primitives are shared. | Consolidate the active viewport lifecycle; keep per-layer camera/selection data and real projection-specific rendering/physics as policies, not separate canvas hosts. |
| P2 | `scripts/browser-benchmark.mjs` now has 1,502 lines and separate Structure/History note paths. A passing test for one entry point is not proof of parity. `scripts/check-architecture.mjs` checks import graphs, cycles and boundaries but cannot detect duplicated behavior. | Add shared behavioral contract scenarios invoked for each entry point. Split test scenarios incrementally, retain actual animation and persistence assertions. |
| P2 | `docs/architecture.md` and `docs/PROJECT_CONTEXT.md` retain historical descriptions of multiple physical canvases, old storage and typed nodes. Later decisions supersede them but an agent can accidentally implement against stale descriptions. | Add a current ownership map; label historical decisions and remove conflicting active guidance after each migration. |

Size evidence (not a quality metric): the prior audit recorded 398 lines for main.js and 512 for the browser runner; current source is 725 and 1,502 respectively. Growth alone is not a defect; the concrete overlapping responsibilities above are.

## Target ownership

```text
Workspace shell
  ├─ existing single canvas (60% with desktop editor, 100% closed)
  │    └─ active projection policy: Structure / Projects / History
  └─ ONE docked editor host (40% for notes, responsive mobile split)
         └─ active content: note / project / task / other appropriate editor

Action + selected/context reference
  → one open/edit/close coordinator
  → existing canonical form + EditorSession
  → existing revisioned command boundary
  → selection/context update through existing workspace state
```

Different views may use different layouts, node glyphs and context defaults. They must not redefine how an editor opens, closes, handles pending changes, saves, releases media, restores focus, or handles a revision conflict. Keep lightweight quick actions and the root canvas menu where appropriate; do not make a giant universal form or turn every button into a full pane. Retain native Folder scrolling. Preserve per-layer camera poses, zoom, semantic content, pinning and physics. Preserve domain, CLI, HTTP and SQLite/IndexedDB contracts. No framework, generic plugin registry, compatibility wrappers or new dependencies.

## Execution sequence

Each slice is independently reviewable; start from green main, write behavioral tests first, use a regular PR, remove obsolete implementation in the same migration. Keep implementation separate from this documentation PR.

### 0 — Characterize the existing behavior and baseline

- Use existing CI success only as baseline evidence, not proof of parity.
- Add a reusable browser scenario for the note pane contract (initial context, focus, actual animated rectangles, no overlay, 40/60 desktop, vertical mobile, save/draft/back/Escape, screenshot media lifetime, error retry, revision conflict). Run for Structure create and History create/edit; expect the latter to fail initially for host parity.
- Identify all callers of `historyEditor`, `nodeNoteEditor`, `NoteCapturePanel`, `setTaskPanel`, `ContextToolbar.showEditor` and `EditorSession`. Keep existing behavior tests as characterization, not replace them with mocked endpoint checks.

### 1 — Consolidate note capture and editing (first runtime PR)

- Generalize `src/presentation/note-capture-panel.js` **in place** into a reusable docked editor host (rename once migrated; no alias). Reuse the sibling atlas layout and actual ResizeObserver. Adopt one host, content loan, transition, focus and exit policy; parameterize content/context, not duplicated CSS for each note entry point.
- Change `history-editor.js` to a single note editor implementation. Creation defaults: current timestamp at save, selected reference when available, title derived from first nonblank line or screenshot fallback. Existing entries retain explicit stored title, timestamp, kind and references unless deliberately edited. Expose metadata progressively so ordinary writing stays notepad-like; preserve editing of existing metadata and cross-reference capability. Preserve image-only notes, ordered blocks, attachment bytes and safe literal text. General History can start a draft without a reference, but must require a valid node, project or ticket before saving (user correction, 2026-12-16). Project/ticket entry points inherit that exact identity. Never silently add a node reference where the context is All.
- Route Structure Create note and History New entry / Edit history entry through the same form/host; reuse the current revisioned EditorSession and do not navigate layers solely to display an editor.
- Remove the separate node-only capture implementation and the floating History write path; read-only note preview/export can remain distinct until shared reading behavior is evaluated.
- Acceptance: same host and note form for every note entry point, same desktop 40% split, reduced motion and responsive bottom split, correct scope/selection, no data/schema changes, no loss of existing note metadata or screenshot functions. Assert save failure leaves the draft and revision conflict protection intact. Exercise HTTP and browser-local IndexedDB; verify on reload.

### 2 — Consolidate the task/project editor host

- Reuse the host from slice 1 for the task editor currently under `#task-editor-panel`, `setTaskPanel`, and its CSS. Keep existing project/task forms and project ownership/assignee defaults.
- Route full editing through the shared host while leaving compact quick actions where they serve a genuinely different task. Preserve create/update, context/selection and read-only guards. Do not silently change approved width policies for non-note editors; make any intentional width difference a host parameter, not another layout.
- Delete the old task panel markup, geometry, controller state, and redundant close/focus wiring after migration. Test open/close, layer switch, draft discard, failed saves, selection, responsive behavior and intermediate geometry.

### 3 — Consolidate editor orchestration and then viewport lifecycle

- Extend `EditorSession` rather than create a replacement. Establish exactly one active full editor owner and one path for open, close, cancel, save completion, pending state, focus/media release and refresh prevention. Inspect existing root menu behavior separately; shared guards must not accidentally block small actions or reintroduce a modal.
- Move common UI lifecycle out of `main.js` and `AtlasController` to existing narrow shared owners. Remove duplicate guards only after characterization tests cover layer change, dataset change, selection, Escape, save/retry, stale revision, refresh during edit and interruption.
- Consolidate gesture binding, backing-store sizing, scheduling, viewport constraints and camera interaction around `ViewportRuntime` and existing shared helpers. Each projection supplies its geometry/render/selection policy and stores independent poses. No rewrite of the approved force engine or native Folder.
- Test one active canvas scheduler/gesture owner, idle frame behavior, stable entity positions, pinning/dragging, morph continuity, reduced motion, and existing 1k/10k-node performance scenarios. Verify actual behavior before deleting unused paths.

### 4 — Enforce the reuse gate

- Keep the existing static architecture check; add narrowly scoped behavioral/ownership assertions where useful (one full editor host, same contract exercised by all entry points, no duplicate active canvas input owner). Avoid regex-based duplication metrics or arbitrary file-size limits.
- Before a feature: identify canonical owner and every entry point; explain why extending/reusing it is sufficient or why genuinely distinct semantics warrant separate code. When replacing behavior remove retired paths; do not leave legacy alternative flows in this POC.
- Update the active ownership map and agent handoff. Test existing and newly affected paths in one matrix, rather than only the path mentioned in the latest prompt.

## Verification and release

Per runtime PR: npm test, npm run check:architecture, npm run benchmark, npm run build:pages, npm run benchmark:browser. Run the same note/task lifecycle assertions from all relevant contexts, actual painted intermediate geometry and physical-device/visual review where available. Do not declare a regression fixed merely because JavaScript parses, a single browser path passes or Pages deploys. No user-data reset, wholesale rewrite, database change or broad formatting sweep. Defer unrelated new UI features until the consolidation is stable.

This is a focused static re-audit of editor and canvas ownership, extending the December 9 whole-repo inventory. It is not a full new symbol-level audit; no runtime source was changed or executed during this planning slice.

Mention acceptance — Structure capture and History create/edit share historyEditor and one picker. Verify keyboard selection, Escape, duplicate disambiguation, saved context links and node backlinks in the browser. Browser validation pending.

### Structure navigation reuse

Projects and Notes links now use the same scene, physics, renderer, picking and placement commands as Structure leaves. Verify both spatial projections in test/layer-nodes.test.js and the parent-scoped navigation round trip in scripts/browser-benchmark.mjs. No per-selection overlay or separate arc hit test remains.

### Touch disclosure reuse

Touch and mouse focus share the same Structure focus callback. Branch commands from the context menu and folder chevrons use the same toggle function. Only Structure enables double-tap. Verify gesture cancellation in contextual-focus.test.js and the full interaction in browser-benchmark.mjs.
