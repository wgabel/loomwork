# Contextual Projects and History editing

## Scope

Projects, tasks and history entries now use the same fixed-side contextual toolbar as Structure. The selected entity remains the anchor; viewport chrome is reserved, but nearby map markers do not cause the shell to change sides. Existing project/task color and work forms, and history entry forms, are borrowed from the original inspector with their event listeners and EditorSession intact. More displays entity details, including full history text, using the existing summary rendering logic. Read-only entities expose reading and exploration only.

## Focus and motion

Explore uses the existing camera and bounded reveal clock in each map. It saves the camera pose, accommodates the selected marker and shell, dims surrounding entities, and progressively reveals genuine entity information. Projects retain their real completion rings; history expands its selected marker. Exiting restores the saved camera, including resize adjustment. Only the active layer drives the shared toolbar; no new animation loop or mutation path is introduced.

## Safeguards and remaining work

Editor navigation uses the existing draft and pending-save guards. Successful commands rebuild the existing views. Standalone creation and Add task still use the existing inspector because creation currently has no selected anchor. The legacy panel remains a fallback until these paths, complex work forms, Folder behavior and browser/device parity are verified.

## Verification

27 targeted tests passed in an isolated V8 harness against branch modules, including three new action-policy cases which failed before implementation. Browser regression additions cover real task edits, history edits, rejected color saves and pending guards, reading surfaces, and actual intermediate focus summary geometry. Full Node, CI and browser runs are pending because local GitHub DNS resolution fails. No physical-device or complete interaction parity claim is made.


## Creation and contextual work migration

New Project and New entry open the existing contextual shell below their explicit initiating controls when no entity is being edited. Standalone creation temporarily clears the selection, without inventing a graph entity or moving the map to a synthetic anchor. Cancel restores the prior selection. Add task stays anchored to the real selected parent project. The original form, status, command, revision and EditorSession are retained; the creation view is released only after the accepted command completes or a guarded cancellation occurs. Creation uses the existing bounded reveal and editor animation, not a second popup.

Structure More exposes Work when the entity has relevant work or permitted creation actions. This transfers the existing work section (including task status, assignment and dependency controls), using the existing ownership helper. Full properties is retained as explicit fallback for final parity verification, along with Folder behavior.

Verification: 30 targeted tests passed in an isolated V8 harness against branch modules, including three new placement/availability tests; modified JS was syntax-checked. Browser regressions cover real contextual creation and work saves, refused history-draft discard, empty history and mobile creation at 320/390px. Full CI and physical-device verification remain pending (local git DNS resolution fails). Do not remove the legacy panel before final regression and functionality audit.
