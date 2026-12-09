# R5b2a — Confirmed cleanup and test reference isolation

Baseline 87c166c (PR #43 merged after contextual atlas slice A). CI 48307000770: 151/151 tests, Chromium and static graph green. Compared all 16 JS/MJS files changed since audited 03dd8c2; none introduces a use of the three candidates. The original symbol inventory is dated, not a fresh full AST audit.

1. RED: extend test/projections-commands.test.js to require that production projections no longer export the independent reference interpolator; extend camera-motion.test.js to require four-argument focus-camera contract. Verify both fail with original runtime.
2. Move the exact reference interpolator and its private edge/lerp calculations into scripts/test-support/morph-reference.mjs (outside Node's automatic test discovery but included in architecture graph). Rewire both existing tests. Keep production folder edge helper, ease and SceneMorph; do not make the oracle depend on the implementation it tests.
3. Remove WorkspacePanels write-only #media field; keep captured media listener. Narrow organizationFocusCamera(node,width,height,current) and update all three call sites. Preserve contextual camera scene argument and existing UI copy/geometry. No other export changes.
4. Verify all Node tests, static architecture gate, benchmark, Pages build/syntax and Chromium. Inspect final diff, no new runtime module or dependencies. Update handoff. R5b2b: split independent browser scenarios into helpers without changing test assertions or runner entrypoint; R5c: type/CLI contracts.
