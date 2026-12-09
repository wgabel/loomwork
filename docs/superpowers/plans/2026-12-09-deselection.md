# Deselect without resetting context
- Add explicit nullable selection to Workspace, preserving initial root/overview behavior and disclosure on clear. Snapshot refresh must preserve null.
- Shared canvas Escape action; miss in each pick adapter clears only on a real click/tap, never a blocked selection, drag, pinch, wheel or orbit click.
- Clear Structure inspector and toolbar/portals, release camera motion without stopping geometry animation. Folder Escape and blank area clear, preserve scroll.
- Projects/History clear selected item and draft after existing guard, keep active context filter and camera. Explicit breadcrumb overview keeps existing fit behavior.
- Escape outside canvas uses existing panel/menu handling first; protect inputs and drafts. Test unit/browser and document evidence.
