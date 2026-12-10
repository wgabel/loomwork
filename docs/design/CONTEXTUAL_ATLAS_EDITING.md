# Contextual Projects and History editing

## Scope

Projects, tasks and history entries now use the same fixed-side contextual toolbar as Structure. The selected entity remains the anchor; viewport chrome is reserved, but nearby map markers do not cause the shell to change sides. Existing project/task color and work forms, and history entry forms, are borrowed from the original inspector with their event listeners and EditorSession intact. More displays entity details, including full history text, using the existing summary rendering logic. Read-only entities expose reading and exploration only.

## Focus and motion

Explore uses the existing camera and bounded reveal clock in each map. It saves the camera pose, accommodates the selected marker and shell, dims surrounding entities, and progressively reveals genuine entity information. Projects retain their real completion rings; history expands its selected marker. Exiting restores the saved camera, including resize adjustment. Only the active layer drives the shared toolbar; no new animation loop or mutation path is introduced.

## Safeguards and remaining work

Editor navigation uses the existing draft and pending-save guards. Successful commands rebuild the existing views. Standalone creation and Add task still use the existing inspector because creation currently has no selected anchor. The legacy panel remains a fallback until these paths, complex work forms, Folder behavior and browser/device parity are verified.

## Verification

27 targeted tests passed in an isolated V8 harness against branch modules, including three new action-policy cases which failed before implementation. Browser regression additions cover real task edits, history edits, rejected color saves and pending guards, reading surfaces, and actual intermediate focus summary geometry. Full Node, CI and browser runs are pending because local GitHub DNS resolution fails. No physical-device or complete interaction parity claim is made.
