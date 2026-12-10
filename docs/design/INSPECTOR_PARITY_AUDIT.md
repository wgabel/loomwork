# Inspector migration — parity and removal audit

Baseline: PR #71 merged; CI run 48496947518 succeeded. Scope here is the final projection-specific gap and secondary action parity. The existing editor factories and revision-aware sessions are intentional shared implementation, not a second UI.

## Operations

| Existing operation | Contextual route |
|---|---|
| Rename, add child, color | Quick Edit / Add / Color in Radial, Cluster and Folder |
| Change parent, create external root | More > Change parent / Add root node |
| Create/remove collaboration links and navigate to linked nodes | More > Relationships |
| Focus, expand, collapse, navigate children | Quick Focus, More > Expand/Collapse children, More > Children; native Folder disclosure |
| Pin/unpin, reset branch, nudge, move selected only | More > Canvas placement, spatial projections only |
| Inspect ID and relevant work | More > Entity details / Work |
| Create/edit work, status/assignment/dependencies | Structure More > Work and Projects contextual edit/creation |
| Project/task color, history scope and entry edits | Projects and History contextual actions |
| New project, task, history entry | Header initiation or real parent anchor in same shell |
| Discard draft / refresh | Back/Escape with existing draft guard; More > Refresh workspace; existing automatic refresh |

Full properties is no longer an item in More. Folder now uses the same ContextToolbar editor, borrowed forms, EditorSession, reveal motion and command path. Its native scrollable table retains the selected row when the footer editor changes height. Folder does not expose Explore or Canvas placement because it has no spatial camera/placement interaction. Quick actions include Color in all writable projections. Existing table disclosure timing is unchanged by this slice.

## Remaining legacy entry points

- `index.html`: header #toggle-inspector and #inspector-panel (including #close-inspector and the two backing form roots).
- `src/main.js`: WorkspacePanels inspector configuration, focus fallbacks for toolbar and layer portals, panel exclusions/observation, panel close calls, header draft guard, and atlas constructor panel ports. Contextual actions no longer route to the panel.
- `src/presentation/atlas-controller.js`: obsolete openInspector port and closeInspector calls; #atlas-details remains the source of live controls for the shared shell.
- `src/canvas/atlas-map.js`, `src/presentation/panels.js`, `src/styles.css`: inspector-related exclusions, compact panel switching and panel-specific layout rules.
- `scripts/browser-benchmark.mjs`: legacy inspector scenarios still exercise meaningful command, draft, revision race, large link search, keyboard and default-root behavior. Migrate those scenarios to the contextual entry points, not merely delete them.

Remove the header panel only after this branch's new Folder and existing regression checks pass. Preserve the underlying form roots in a hidden source container (or detached ownership equivalent) and retain original form/session logic. Provide explicit accessible root selection/action navigation instead of opening a panel for an overview. Replace focus fallbacks with the active canvas/treegrid or relevant navigation control. Audit live status and error feedback after removal; do not make a hidden source the sole user-visible status. Keep navigation's existing compact behavior. No domain/schema changes are required.

## Verification

33 targeted tests passed in an isolated V8 harness against branch modules, including three new Folder action-policy cases (two failed before implementation). Modified JS and browser script parse. Browser additions exercise actual intermediate docked editor geometry, selection visibility, rejected view-change draft discard, real rename round trip, branch toggle, keyboard Enter, and 320/390px mobile editor bounds. Local git ls-remote fails DNS. Full CI and device visual review remain pending. The old header panel is deliberately retained for this parity gate, not considered removed.


## Final removal implementation

PR #72 was merged after successful CI (run 48517954361). The subsequent cleanup removes the header inspector toggle, close control, panel, panel-specific layout CSS, panel observer/exclusion references and obsolete panel ports. `#editor-sources` is permanently hidden and contains the existing `#details` and `#atlas-details` live form roots; these are ownership containers, not a second user-facing editor. `borrowControls` still transfers the original controls, status and listeners. Structure's unused duplicate focus/branch/refresh controls and callbacks have been removed from the source renderer. All domain commands, revision checks, layout operations, draft protection and editor factories are retained.

Navigation is now the sole workspace panel (`WorkspaceNavigation`); compact selection and Escape close it and restore native focus. Root selection remains accessible through the existing Root nodes navigation rather than implicitly opening an editor on overview. Toolbar/portal fallback focuses the active canvas or Folder treegrid. A concise header live status shows accepted saves and workspace/layout errors after a contextual editor closes; rejected saves remain in the borrowed form.

Browser characterization scenarios were migrated rather than deleted: production branch motion/stall checks, cluster placement, root branch collapse/expand, draft rejection on navigation and layer change, rename/color/add/root/link persistence, held snapshot versus accepted save, static IndexedDB creation, mobile navigation, large bounded relationship selection and draft-protected Escape. The Escape sequence is explicitly contextual: first close the editor (guarded), then clear selection. Tests check legacy panel/control absence and visible save feedback.

Verification: 34 targeted tests passed in isolated V8 harnesses against branch modules (33 existing plus one navigation-only test that failed on the previous implementation). Modified JS and browser script parse; HTML structural check confirms no legacy inspector elements and hidden source ownership. Local git ls-remote was retried and fails DNS, so full Node/architecture/build/browser CI and physical-device verification remain pending. The legacy visible inspector removal is implemented, not yet certified by full regression CI.
