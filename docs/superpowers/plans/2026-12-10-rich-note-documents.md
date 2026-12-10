# Rich notes — versioned content foundation (slice 2)

Approved requirements: [visual memory roadmap](../../design/VISUAL_MEMORY_ROADMAP.md). Use existing HistoryJournal, revisioned commands, SQLite/IndexedDB row mapper, contextual editor. No raw HTML contenteditable or extra note subsystem.

## Contract
- Optional `document: {version:1,blocks:[{type:'text',text:string},...]}` is the canonical ordered content when supplied; `content` remains the derived plain-text projection for existing search/scene/CLI readers. Join text blocks exactly, no implicit separator or Unicode/newline normalization.
- Legacy entries without document remain unchanged; read as one text block on demand, migrate on explicit editor save. Never interpret old strings (even JSON/HTML-looking strings) as markup. Existing command callers can still use content; a content-only update to a structured text note replaces text only, or retains exact blocks if unchanged. Supplying inconsistent document and content fails validation. Reject unknown versions, extra fields, invalid blocks, and image/todo blocks until their transactional storage/reference contract exists.
- Persistence: nullable document JSON column in SQLite history_entries, additive idempotent migration inside constructor transaction; same field stored in IndexedDB row (no store/index change necessary). Do not rewrite untouched legacy rows on unrelated changes. No image bytes in these snapshots. Shared command/CLI supports document JSON; legacy --content unchanged.
- Editor retains existing native textarea for this text-only slice, preserving block boundaries on unchanged saves. A shared safe DOM reader renders ordered text with textContent, preserves line breaks. Existing sample notes use legacy fallback. Next slice replaces textarea with inline capture/reading of real persisted screenshot blocks, validates MIME/dimensions/limits, atomic payload commit and lazy retrieval. No dangling references or pretend image support.

## Implementation and tests
1. Add failing domain/command/row tests for rich document, legacy text, invalid input, explicit updates, revision conflict and unchanged rows.
2. Add pure src/domain/note-document.js; update history.js and history-commands.js to normalize at the aggregate boundary.
3. Extend workspace-rows and SQLite additive schema migration. Test actual old database migration/reopen, unchanged row behavior and rollback.
4. Use same canonical document helpers in historyEditor and safe reader; keep existing form controls and draft guards. Add CLI --document and browser round trips through local HTTP and static IndexedDB with actual note edits. Preserve note identity, timestamp, references, and timeline.
5. Verify full Node/architecture/benchmark/browser CI; record limitations and next screenshot-storage phase.
