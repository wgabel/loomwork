# Loomwork

Canvas-first work management. A generic node hierarchy is the primary navigation surface.

## Run locally

Requires Node.js 22 or newer; no runtime dependencies.

```sh
npm start
# open http://localhost:4173
npm test
npm run benchmark
```

The prototype is a static ES-module web application. It contains synthetic organizations only. Choose **10k nodes** to exercise the larger data set, use the mouse wheel to zoom, drag to pan, click to inspect and double-click to focus a branch. Search also supports keyboard navigation through ordinary browser controls. Deeper branches are collapsed initially; expand a selected branch or use Expand all.

See [architecture](docs/architecture.md), [roadmap](docs/roadmap.md) and [agent instructions](AGENTS.md). Benchmark numbers are machine-dependent and do not establish browser frame rates. Authentication, real storage, authorization and task management are not implemented yet.

## Projections and CLI

Choose Radial tree or Folder table. The view animates the same visible IDs over 450 ms (reduced-motion preference respected). The local workspace is shared with the CLI; synthetic 1k/10k demos remain read-only. The browser refreshes local changes approximately every 2.5 seconds.

Run `npm start`, then in a second terminal:

```sh
npm run cli -- list
npm run cli -- add --parent d-0-t-0 --name "Alex Example"
npm run cli -- rename --id ENTITY --name "New name"
npm run cli -- move --id ENTITY --parent d-1-t-0
```

The server persists mutations atomically in ignored `.loomwork/structure.json`. Set LOOMWORK_DATA to choose a different file. This is a local single-process, unauthenticated prototype: never expose it publicly or enter real employee data. People are organization records, not authenticated user accounts. Browser write controls, real authentication and multi-user storage are future work.

## Browser benchmark

```sh
npm install --no-save --package-lock=false playwright@1.51.1
npx playwright install chromium
npm run benchmark:browser
```

The browser benchmark launches an isolated temporary local workspace and measures four 10,513-node transitions in Chromium, then verifies CLI-to-browser synchronization. It reports frame interval p95 and CPU update/draw p95 separately. CI installs browser tooling only for the browser job.

Select a node to reveal contextual actions; explicitly open the inspector to edit. Save its name, move it to a valid parent, or add an allowed child. Changes use the shared command API and are persisted. The large demo datasets are read-only. Close the inspector to gain canvas space; selecting a node does not open it automatically.

## Public GitHub Pages demo

Enable **Settings → Pages → Build and deployment → Source → GitHub Actions** once. The deployment workflow publishes the frontend on main after relevant code changes; documentation-only changes do not deploy. The expected URL is https://wgabel.github.io/loomwork/.

The Pages build selects a browser-local workspace adapter using the same domain and application commands. Edits persist in localStorage on that browser only. The local server/CLI is not exposed or connected to the public site. No actual employee data should be entered. To build the static site locally, run npm run build:pages (output: dist/).

### Multiple roots

Select the primary root and use **Add root node** in the inspector, then add arbitrary children and optionally link it to a node in the primary structure. Overview shows all roots; Focus isolates one subtree. Choose External companies (demo) in workspace settings for a read-only example. CLI: `npm run cli -- add --kind company --organization-type vendor --name "Supplier"`, `npm run cli -- link --external EXTERNAL_ID --internal d-0-t-0`, `npm run cli -- unlink --id LINK_ID`. Existing saved workspaces are migrated on read without changing entity IDs.

### Work management

Open the Work section in an organization inspector. Create a project on a company, department or team. Select a team/person (internal or external), then create an assigned work item in a project. Expand a work item to edit its title, status, assignee and dependencies. The Work toggle adds open-assignment counts to graph labels. CLI examples: `npm run cli -- project-add --title "Migration" --owner d-0`, `npm run cli -- work-add --title "Review API" --project PROJECT_ID --assignee d-0-t-0`, `npm run cli -- work-update --id ITEM_ID --status in-progress`, `npm run cli -- dependency-add --id ITEM_ID --dependency PREDECESSOR_ID`. See --help for more.

### Atlas navigation and colors

Use the vertical rail to move between Companies, Projects and History. Select a project or ticket to zoom into it. Header breadcrumbs return to ancestor contexts; the Companies crumb returns to the workspace overview. Layout, expand/collapse and work counts are under workspace settings. Select an editable organization node, project or ticket and use Color / Save color (Use default clears the override). CLI: `npm run cli -- set-color --id ENTITY_ID --color "#7398d1"` or `--color inherit`. Synthetic examples remain read-only.

### Arrange the company map

In the radial company view, drag a node to move its branch or Shift-drag to move only that node. Touch: hold then drag. Drag empty space to pan. Moved nodes are pinned automatically. The inspector's Canvas placement section also offers pin/unpin, directional movement and branch reset; workspace settings reset all placements. These are browser-local visual preferences, not organization edits. Folder view retains automatic rows.

### POC schema reset

Structure nodes have no predefined kind. No migration from typed company/department/team/person records is supplied. The new browser workspace uses `loomwork:structure:v1` and the new placement key uses `loomwork:layout:structure:v1:`; local API defaults to `.loomwork/structure.json`. Old files and localStorage keys are not deleted. Explicitly configured LOOMWORK_DATA must contain the new schema or point to a fresh file.
