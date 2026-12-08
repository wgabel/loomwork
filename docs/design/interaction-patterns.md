# Interaction patterns

Selection opens the contextual inspector without navigating away. Selection, focus scope, and collapsed state are distinct. Double-click/focus enters a subtree; breadcrumbs return to ancestors. Search can reveal an entity; offer explicit return to overview. Keep selection stable across projections. Keyboard and touch must reach the same actions.

Inspector: name and useful parent/context first; separate properties, actions and children. Stable ID/type read-only; advanced ID can be copied. Use a single shared component and discovery from application contracts. Edits are saved explicitly; preserve dirty drafts through layout changes and warn/offer discard on selection change. Async save disables duplicate submission only; display success/failure/conflict recovery. Do not silently overwrite another revision.

Folder projection: indentation, disclosure controls, type, accessible selection, and scroll anchor. Virtualize or window large row sets, never instantiate 10k controls. Clicking an entity should not refit the entire view. Provide navigation without requiring a mouse. Keyboard proposal: arrow navigation, Enter to inspect, Left/Right for collapse/expand, Escape close inspector and restore focus; validate against native tree semantics before implementation.

Mobile: explicit controls for zoom and overview, two-finger pinch and pan, one overlay at a time, accessible dismissal; maintain canvas context. Separate search, inspector and main canvas.

The initial shell uses native confirmation before abandoning a dirty inspector when changing selection or dataset. Closing/reopening the inspector preserves the draft. A pending save blocks conflicting navigation until the result is available. Compact panels are mutually exclusive; Escape returns focus to their toolbar trigger. Full accessible tree navigation, pinch and drag gestures remain separate implementation work.
