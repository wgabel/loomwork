# R0 — maintainability verification baseline
Date: 2026-12-09. Runtime baseline: main at `58bb95a8d2e3dec32b1c38a6b2787c8b1032a6a8` (audit PR #23 merged). This slice changes only tests and documentation; no application behavior change.

## Superpowers workflow
Use the repository's using-superpowers, writing-plans, test-driven-development, systematic-debugging, requesting-code-review and verification-before-completion instructions. This is characterization, not a bugfix: tests should pass against the unchanged runtime. No production code is being written. If a new test fails, investigate whether it captures existing intended behavior or exposes a real bug; do not change production code or weaken assertions merely to pass. Use separate reviewed fixes if required.

## Baseline evidence
[Main CI run 48275890060](https://github.com/wgabel/loomwork/actions/runs/48275890060), test job 148205424931, browser job 148205425398. Both completed successfully. Logs explicitly report 108 tests, 108 passed, 0 failed, 0 cancelled/skipped; npm benchmark, Pages build, syntax and browser benchmark steps succeeded. These are actual GitHub runner outputs, not independently executed local tests. Local git ls-remote failed DNS resolution of github.com; local Node is v22.16.0. No local checkout or independent reviewer subagent was available.

### Node benchmark (median milliseconds)
| Nodes | Model | Workspace + layout | Index | 100 queries |
|---:|---:|---:|---:|---:|
| 1,097 | 1.28 | 2.65 | 0.22 | 0.67 |
| 10,513 | 11.23 | 10.36 | 0.69 | 0.52 |
| 20,521 | 18.64 | 17.45 | 1.54 | 0.37 |

### Chromium transition benchmark
Chromium 134.0.6998.35, headless, AMD EPYC 7763, 1440×900, DPR 1. Frame interval and CPU draw/update are distinct metrics.

| Transition | Nodes | Frames | p95 frame ms | p95 CPU ms | Elapsed ms |
|---|---:|---:|---:|---:|---:|
| Expand radial | 10,513 | 28 | 16.7 | 7.6 | 457.5 |
| Radial → folder (first) | 10,513 | 19 | 83.37 | 42.1 | 477.9 |
| Folder → radial (first) | 10,513 | 23 | 50.1 | 13.5 | 518.2 |
| Radial → folder (second) | 10,513 | 21 | 50.0 | 13.3 | 465.0 |
| Folder → radial (second) | 10,513 | 23 | 50.0 | 5.1 | 470.3 |
| Collapse radial | 273 final | 28 | 16.7 | 2.6 | 454.2 |

The first folder transition is the most expensive sample. Do not treat this single shared-runner measurement as a user-device FPS guarantee or an optimization target without repeat samples. Preserve the same fixture, viewport, DPR and motion mode for comparisons. [17 screenshot files in CI artifact 16270610391](https://github.com/wgabel/loomwork/actions/runs/48275890060/artifacts/16270610391); artifact upload verified, images not independently inspected in this session.

## Characterization coverage and additions
Existing scripts/browser-benchmark.mjs covers Structure dirty drafts on selection/layer change, real commands via CLI/API, project/ticket creation, successful project color edits, native folder scrolling/density, morph timings, semantic labels, reduced-motion/mobile interactions, static IndexedDB concurrency and rollback. Existing Node tests cover the pure geometry and domain/adapter boundaries. Do not duplicate those fixtures or create another browser runner just for this slice.

Added to existing browser benchmark:
- Project color draft remains intact when History navigation is declined.
- Simulated HTTP 409 is surfaced in the actual project editor; input and save remain usable and draft survives.
- Hold the real command POST with a controlled promise; pending save disables controls and blocks layer change; release, then check committed color by existing breadcrumb and persisted snapshot checks.
- Open an independent page against the existing isolated server, hold a real snapshot response, switch to read-only demo, deliver the obsolete response, verify selection and displayed dataset remain unchanged. No arbitrary delay controls the race.

Acceptance: new scenarios pass in the same Chromium job with unchanged runtime, existing tests and screenshots remain, diff has no src/index/dependency changes. PR CI for this new slice must be checked before merging; no success claim for the new tests yet.

## Remaining R0 work
- Full AST-aware dependency/reachability and duplication analysis (inventory exists in architecture audit; no exhaustive dead-code claim). Treat test-only reference functions and runtime dynamic selectors separately.
- More async characterization: older poll following a newer successful mutation, multiple out-of-order polls, rejected refresh after dataset switch (check whether error status leaks). Test with controlled responses before extracting synchronization in R1.
- Review actual screenshot artifact and compare on representative hardware where available.
- Run/inspect this slice's CI and update handoff with results; if failures occur use systematic debugging. No runtime refactor yet.

## Next slice
After R0 evidence, use writing-plans for R1 snapshot acceptance and command contracts. Reuse workspace-state, applyCommand and existing client/storage interfaces. First preserve current acceptance behavior under deferred promises, then consolidate without changing revision policy, polling cadence, selection or UI. Do not conflate fixing a newly demonstrated bug with a pure refactor.


## R0 follow-up — revision ordering
PR #24 merged at `97cbc4b26477b6a525b6564a319932698614f9a2`. [PR CI 48276550345](https://github.com/wgabel/loomwork/actions/runs/48276550345) succeeded: test job 148207739254 reported 108/108, zero failures/skips; browser job 148207739001 succeeded, including the first R0 characterization scenarios. The earlier baseline is retained for comparison.

Second test-only slice: existing browser benchmark now selects the persisted `browser-sync` node on its independent race page, captures a real GET response and exact request identity, commits a newer rename through the actual editor, releases the older response and checks the newer title remains. It also delays an intermediate server snapshot while a second external revision is committed via the same HTTP command endpoint; a later refresh applies the latest revision and the old response must not revert it. The original fixture name is restored. The previous dataset-switch scenario remains. No runtime edits; no fresh local browser execution; verify this slice in CI before merge.

### Investigated synchronization hazard
In `src/main.js:344–353`, `refreshShared` captures the dataset generation token and checks it after successful GETs, but its catch branch unconditionally changes #connection to 'Workspace storage unavailable'. A rejected request after switching datasets can therefore report an error for a workspace that is no longer active. This is a source-confirmed missing guard, not a browser-reproduced bug yet. Do not lock this behavior into a characterization test. Next R1 slice: use a deferred failed GET, switch to read-only demo, then assert its connection text remains 'Read-only synthetic demo'; verify red before adding the smallest current-dataset error guard. Keep active-workspace failure reporting, preserve loadDemo's existing token check and existing revision comparisons (refresh <=, command <). Separate this behavior fix from the subsequent mechanical extraction of shared snapshot acceptance. Review older failed polls after newer successful polls separately rather than broadening the fix without evidence.

Remaining gates: PR CI for the new cases, AST-aware dependency/reachability analysis and actual visual review remain unverified. Do not claim R0 is fully complete or delete code based on the inventory alone.


## R0 verified revision ordering and visual baseline; R1 prerequisite bugfix
PR #25 merged at `be4968b84b879ab5b3ff3be6c554b7956101fe8f`. [CI 48279322709](https://github.com/wgabel/loomwork/actions/runs/48279322709) passed both test and browser jobs; 108/108 Node tests, zero failures/skips. Stale refresh after save and out-of-order polls now have verified browser regression coverage.

Downloaded and reviewed all 17 screenshots from [artifact 16271600729](https://github.com/wgabel/loomwork/actions/runs/48279322709/artifacts/16271600729), nine 1440×900 desktop and eight 320/390×844 mobile screenshots. Structure, Projects and History, native folder table, contextual toolbar, explicit inspector, pin/manual layout and semantic detail are represented. Mobile captures preserve the right-side layer rail and bottom-sheet inspector, with map above it. This is a visual baseline, not a physical-device test or exhaustive accessibility audit. Do not treat existing label truncation/overview sparsity as a regression introduced by later refactors.

Superpowers systematic-debugging/TDD: draft PR #26 RED commit `e9e218f19a575b8a69a84cf7e0039882a4fa4c25`, [CI 48280486498](https://github.com/wgabel/loomwork/actions/runs/48280486498), browser job 148221419179, failed at the intended assertion: expected 'Read-only synthetic demo', actual 'Workspace storage unavailable'. The active-workspace failure scenario reached the intended error state first. Root cause: refreshShared captures generation but fails to check it in catch. GREEN candidate `55135238f6227554d928e95954332f70f9ee2cad` adds the same token/dataset guard to catch; active errors still reported. No new abstraction, no change to polling, revision rules, storage or UI layout. Full CI at final branch head required before merge. Do not claim green until verified. Remaining AST-aware dependency/reachability analysis is independent of this targeted bugfix and must precede dead-code removal.
