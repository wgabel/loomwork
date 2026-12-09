# R5b1 — Module and symbol reachability audit (2026-12-09)

## Scope and evidence

**Baseline notice:** After this audit, PR #44 (contextual atlas slice A) advanced main to `8ad1a657265555bf7b6d676f38b956496714ed91`. The results below remain dated evidence for the audited commits, not a fresh inventory of PR #44. Recheck candidates against the current source before making changes.

Original refactoring baseline: `48d8e53d4382e8932ef598c54578ae2f7b2bfae6` (R5a, PR #41), CI [48298285985](https://github.com/wgabel/loomwork/actions/runs/48298285985). Main advanced independently with PR #42 (intentional contextual focus behavior). Current audited baseline: `03dd8c23310509443d7d7d74a1f4711fa846810a` (main, CI [48300860855](https://github.com/wgabel/loomwork/actions/runs/48300860855)). Audit branch synchronized with main; application, scripts and tests were obtained from branch-scoped source-only CI artifacts 16282906447 and 16284972682 (one-day retention; no data or secrets; temporary upload step removed from final diff). Current source snapshot has no code differences from that main baseline.

Actual local verification on Node v22.16.0: original 144/144 tests passed; current 148/148 tests passed (0 failed/skipped/cancelled), architecture gate, benchmark, Pages build and source/script syntax checks passed. Current benchmark medians (ms, local container; not comparable as a hardware-controlled regression series):

| Nodes | Model | Workspace + layout | Index | 100 queries |
|---:|---:|---:|---:|---:|
| 1,097 | 1.96 | 2.60 | 0.26 | 0.66 |
| 10,513 | 12.13 | 11.37 | 0.86 | 0.43 |
| 20,521 | 26.37 | 27.24 | 2.09 | 0.49 |

## Method

1. Run existing `node --experimental-vm-modules scripts/check-architecture.mjs` to parse static ESM dependencies and establish entrypoint closures.
2. Use locally available TypeScript compiler API 5.8.3 (no dependency installation, no repository dependency change): createProgram for every src/scripts/test JS or MJS file, allowJs/checkJs/noEmit, NodeNext resolution, noUnusedLocals/noUnusedParameters. Enumerate value exports with getExportsOfModule; normalize alias symbols with getAliasedSymbol; traverse AST identifiers and literal element-access expressions with getSymbolAtLocation, exclude declarations and import/export specifiers. Count references by enclosing file's runtime closure vs tooling/test. Inspect literal import() and namespace uses separately. Inspect source and textual call sites for candidates. Report only relevant unused diagnostics 6133/6192/6196/6198; this is not a successful full checkJs/type-check claim.
3. Static symbol references are not proof of actual execution, and this is not whole-program call-graph analysis. Dynamic property access, reflective invocation, object/class members and externally consumed public exports may not be fully resolved; JSDoc types are excluded from value-export counts. No production code is deleted based on this inventory.

## Verified counts

| Metric | PR #41 baseline | Current after PR #42 |
|---|---:|---:|
| JS/MJS modules scanned | 90 | 91 |
| Source modules | 57 | 57 |
| Static dependency edges (incl. tooling/external) | 327 | 337 |
| Browser closure modules | 56 | 56 |
| Server closure modules | 10 | 10 |
| CLI closure modules | 3 | 3 |
| Static violations/cycles | 0 | 0 |
| Statically unreferenced source modules | 0 | 0 |
| Tooling-only source modules | 0 | 0 |
| Source value exports | 126 | 127 |
| Value exports without resolved references | 0 | 0 |
| Value exports referenced exclusively by tests/tooling | 1 | 1 |
| Value exports referenced only within declaring module by runtime | 15 | 15 |
| Unused local/parameter/private-field diagnostics | 3 | 2 |

Closures overlap; do not sum them. Seven literal dynamic import expressions (3 browser benchmark, 4 tests) and eight namespace imports (all tests) inspected; no dynamic import expressions in source. Current static edges: canvas→canvas 33, canvas→presentation 6, canvas→application 1; presentation→presentation 21, presentation→canvas 3, presentation→application 2, presentation→infrastructure 2; application→application 5, application→domain 3; domain→domain 3. Existing cross-layer canvas/presentation adapters remain intentional under R5a policy. No actual module cycles. Browser closure excludes SQLite and external modules.

## Findings and recommended action

| ID | Evidence on current baseline | Classification | Priority / cost / risk |
|---|---|---|---|
| S1 | `src/canvas/projections.js:37 interpolateScene`: four calls, all in `test/morph.test.js:10` and `test/projections-commands.test.js:19,22,23`. Independent reference interpolation validates 10,513-node prepared morph, identity/endpoints. | Live test oracle, not dead. Move to test support (or retain with explicit explanation); do not replace oracle with production algorithm or delete coverage. | Low / small / low |
| S2 | `src/presentation/panels.js:3–5 #media` is assigned, never read. Constructor's captured media object drives listener and responsive state. | Confirmed write-only private field. Remove field/assignment only; keep media listener and breakpoint behavior. | Low / small / low |
| S3 | `src/canvas/organization-focus.js:4 organizationFocusCamera(scene,node,width,height,current)`: scene unused. Calls in main.js:137, organization-focus.js:14, camera-motion.test.js:32. | Unused parameter; narrow signature and update all call sites together if useful. Contextual camera still needs scene. | Low / small / low |
| S4 | Earlier `main.js animateProjection(reason,anchorId)` unused anchorId diagnostic. PR #42 now uses anchorId in contextCamera at main.js:176. | Resolved by independent feature change; retain. | No action |
| S5 | Six exports have only local runtime use and no resolved tooling/test references: dayNumber (atlas-layout.js:6), MIN_SCALE (camera.js:1), movableBranch (manual-layout.js:33), folderProjection (projections.js:7), WORKSPACE_DATABASE_NAME (browser-workspace.js:5), layers (layer-deck.js:1). | Visibility reduction candidates, not dead implementations. Consider making private/module-local only after confirming intended public/test API, including browser evaluate imports. | Low / small / low–medium |

Nine additional local-runtime exports are explicitly used by test/tooling: hydrateWorkspace, Workspace, DETAIL_REVEAL_MS, avoidOverlap, SceneMorph, FrameClock, layoutStorageKey, contextActions, layerPosition. Keep these useful test seams. All other value exports have resolved runtime references outside their declaring file. No justification for deleting a whole source module or replacing functional implementations.

## Visual regression evidence for R1–R5a

Compared actual screenshots from PR #25/R0 (CI 48279322709 artifact 16271600729) and PR #41 (CI 48298285985 artifact 16280779485). 17 matching filenames: 9 desktop 1440×900, 8 mobile 320/390×844. All 17 have identical dimensions and decoded RGB pixels (MAE 0, changed pixels 0). Inspected paired contact sheet. One additional R5a screenshot (desktop-bounded-link-search.png) covers new bounded search and has no R0 counterpart. This confirms these captured states, not every interaction or physical device performance. PR #42 intentionally changes focus geometry and is outside this exact-pixel comparison. R4 idle fillRect samples were zero across all three active-layer cases (CI 48295382241, 48296251262, 48297267394); not total CPU.

## Next steps

R5b2: small test-support cleanup and test organization; keep reference oracle and all browser assertions/screenshots; avoid introducing a generic test framework. R5c: assess incremental JSDoc checking and narrow CLI command construction, do not introduce new dependencies without approval. Preserve existing contextual focus behavior from PR #42. R0 static inventory and visual baseline now have concrete evidence; exhaustive dynamic call-graph and physical-device verification remain outside this audit. No independent reviewer/subagent available; manual inspection and actual tool runs used.
