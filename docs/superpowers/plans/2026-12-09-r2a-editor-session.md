# R2a — Shared editor session lifecycle

**Goal:** Reuse the Inspector's draft/save logic in both Structure and Projects without replacing their content, controls, navigation, or layout.

**Design:** One small presentation-only EditorSession per editor instance. It owns pending state, draft checks, guarded leave and one async save sequence. It does not construct DOM, commands, transport, selection, or revision state. Existing colorEditor and work-section remain. Each render creates a session view (keyed by object identity); stale completion cannot update a replacement view. Structure retains its multi-draft confirmation, status copy/state and dirty event tracking; Projects retains its single color confirmation/reset and status copy. Preserve the existing Project pending gate across its synchronous rerender during execute; clear it when the operation settles. Do not introduce a generic form framework.

## Task 1 — Test first
- Add Node tests to test/editor-session.test.js for draft checks and discard, read-only and concurrent save guards, foreign draft confirmation, success/error transitions and control restoration, stale completion after view replacement, and preserving pending through the Project rerender.
- Run RED and verify new failures reflect missing session API, not test fixture errors.

## Task 2 — Shared session
- Add src/presentation/editor-session.js, no imports, DOM access or global window. Session holds a current view with draftChecks, controls and dirty flag; beginView({writable,revision,announce, ...}) returns view, replacing the prior view. View references are used to prevent stale operations. A caller-provided confirm callback retains existing wording. register via existing arrays and callbacks so work-section remains unchanged.
- Common run(view,command,ownDraft) handles guard, confirmation, pending, disables registered controls, saving status, execute with captured revision, success/failure, and completion. Preserve initially disabled controls (notably color reset and empty dependency choices); never enable read-only controls. Success callbacks remain specific to each presentation. Reset/replace semantics preserve existing navigation rules; do not broaden save policy.
- Integrate Inspector and AtlasController. Keep #key/detailKey in the respective renderer; no UI copy/style changes. Reuse shared colorEditor. Keep main.js cross-layer announcements unchanged in this slice; evaluate the hidden inspector announcement separately.

## Task 3 — Verification
- Run npm test, npm run benchmark, npm run build:pages and npm run benchmark:browser. Existing real browser tests cover cancellation, pending and rejected project saves, Structure draft navigation, successful saves and read-only state. Check new regression tests, review diff and actual desktop/mobile artifacts. No source changes outside editor lifecycle and tests/docs.
- Record evidence and remaining gaps. No merge before green. Native skill invocation/subagent/local browser not available through GitHub-only environment; read vendored skills directly and use CI.

R2b follow-up: evaluate save status routing, additional editor parity and control edge cases; only fix proven behavior differences. No unrelated query or canvas refactor.
