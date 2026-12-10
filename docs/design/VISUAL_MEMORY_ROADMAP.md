# Visual memory: exploration, rich notes and shared todos
Approved user direction, 2026-12-10. This document supersedes the older ratio-ring and text-first focus designs where they conflict. Read REQUIREMENTS.md first; no change to R01/R02.

## User intent and information economy
- Loomwork is an extensible visual external memory atlas, not an administrative dashboard.
- Selection is for acting, exploration for understanding. Quick actions should have at most four prominent choices (Rename, Add, Explore, More; adapt to eligibility). Secondary operations remain discoverable, including hierarchy navigation, color and cross-layer context. One shared contextual shell, not a reinstated inspector.
- In focus mode show information first, actions second. No generic "Entity overview" heading, node type ("Root node"), duplicated name already on node/breadcrumb, or technical explanations when a meaningful visual suffices. Repeat information only if it serves orientation/accessibility, not decoration. No unnecessary scrolling when space is available. Responsive right/bottom composition, selected node/label protected, animate size and camera from displayed frame, restore camera on exit.
- Visuals first, meaningful numbers second, concise text when necessary. Use actual child/descendant structure and relationship data; remove misleading direct-child/descendant progress ring. Use real completion data for work, real chronological activity for notes. Each visualization has a data source, eligibility, accessible equivalent, bounded rendering and a detail navigation route where useful. No fake production metrics, empty charts, predetermined node types or a broad plugin framework. Keep category order/positions stable; omit unavailable summaries without duplicating markers and counts. Keep generic nodes generic.
- Reuse the application queries, renderer, fixed-side placement, RevealMotion, CameraMotion, EditorSession and command boundary. Preserve permissions, draft/revision checks, keyboard and reduced motion. No per-node DOM or per-frame domain scans in production.

## Rich notes
- Extend existing HistoryJournal and historyEditor, not a competing notes subsystem. Notes are timestamped chronological entries, may retain meeting/decision kinds, link to multiple Structure nodes/projects/work items; appear on History timeline and via Structure context markers. One record, multiple projections.
- Capture rich ordered text and inline screenshots from clipboard (Ctrl+V), including multiple images interleaved with paragraphs at caret; retain original pixels/quality by default, display bounded previews and allow full-size reading. Structured versioned blocks (text, image reference, later todo reference) preferred over arbitrary HTML; existing plain text migrates losslessly. Preserve line breaks, draft paste/remove, failed saves, keyboard, touch and accessible image descriptions. Safe renderer, never inject untrusted HTML or scripts; validate MIME, dimensions, byte limits, reject unsafe formats.
- Image bytes must actually persist in the database, not local file paths, transient object URLs or external image hosting. SQLite BLOB, IndexedDB Blob; stable image identity and metadata; export self-contained HTML with embedded data:image/...;base64,... and JSON export with embedded data. Base64 is an export encoding, not required as database representation. Atomic note/image commit or explicit staged cleanup; integrity checks, orphan handling and round-trip tests. Do not lose data on migration.
- Existing adapters load full workspace snapshots; do not include full-size screenshots in every poll/scene/query. Load bytes on demand with bounded previews, release object URLs, indexed metadata/ref lookups and measured memory/transfer costs. SQLite and IndexedDB parity, CLI/headless commands for records and attachments, backup/export/import, revision conflicts and quota errors. Public fixtures must contain synthetic images only; real screenshots may include sensitive work data.

## Todos
- Extend current WorkPortfolio rather than create a separate competing task engine: work items may exist without a project (standalone todo), optional project association, one stable ID/status, existing statuses and assignments/dependencies as appropriate. Decide optional assignment and migration details in dedicated slice; no required dummy project. Preserve existing project tasks and validation.
- Many-to-many note-to-work references: create todo from selected note text or inline editor; insert an existing todo into another note; complete/reopen once anywhere and reflect everywhere; navigate to all source notes. Notes retain chronological evidence; they do not own copied todo states. Linking/unlinking must not silently delete shared work or duplicate it. Node and project association independent of note links.
- Structure markers use existing portal/mark infrastructure, aggregate by stable semantic category, reveal with zoom/selection; Notes leads to filtered History, Todos to contextual work queue, Projects to existing Projects. Direct/branch scope clear and deduplicated across multiple references, count each ID once. Do not add a fourth atlas layer by default. Explore summaries may show real hierarchy, work completion/status, note activity over a labelled time range and relationships, only when useful. Avoid separate redundant History/Notes marker if same dataset/scope.

## Delivery sequence
1. Exploration redesign in existing lab, then production parity: compact quick actions, information-first focus, responsive nonredundant summaries, real hierarchy visual and predictable transitions.
2. Versioned rich note content and editor, lossless plain-text migration, safe rendering.
3. Clipboard screenshots + transactional SQLite/IndexedDB persistence.
4. Lazy retrieval, previews and self-contained HTML/JSON export/import.
5. Generalize work items to optional project, standalone todo creation/status.
6. Note/work reference graph and deduplicated queries.
7. Inline create/link/check todo in notes.
8. Structure notes/todo markers and contextual navigation.
9. Actual activity/status summaries integrated into Explore; unify across layers.
10. Performance (large workspace, many images), accessibility, CLI/storage parity and browser regression.

Each slice must stand alone, tests first where practical; verify actual intermediate geometry, reduced motion, draft guards and mobile widths 320/390. Benchmark large workspaces; do not infer physical-device performance from CI. No implementation claim for later phases until code and checks exist.
