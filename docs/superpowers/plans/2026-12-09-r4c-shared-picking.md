# R4c — Shared picking algorithm and viewport entry point

Goal: share hit testing across Structure, Projects and History, not selection semantics or display rules.

1. Add test-first viewport picking coverage to test/canvas-ux.test.js: absent scene, camera transforms, independent viewports, Structure default 5/12 CSS pixel mouse/touch tolerance, atlas 7/14 tolerance, custom eligibility and opacity policies, destination filtering, stable nearest-center tie ordering, table-row hit and moving index parity. Verify intended RED.
2. Extract existing nearest circular hit loop into spatial.js as hitCircular(index,x,y,tolerance,eligible); SpatialIndex.hit delegates and pickScene calls it for any query-capable index, including morph/drag. Keep existing table-row logic. Extend pickScene options with mouseTolerance=5,touchTolerance=12,minOpacity=.5; minOpacity=null skips opacity check for atlas parity. No new runtime module or registry.
3. Extend ViewportRuntime.pick(point,options) to use its existing matching scene/index/camera. main.js hit delegates with existing destination/visibleNode predicate; AtlasMap.pick delegates with 7/14 and minOpacity:null plus existing kind/scale eligibility. Keep onSelect, canSelect, workspace selection, focus and drag guards in their owners. No changes to native folder navigation or actual rendered marker geometry.
4. Run all Node tests, benchmark, Pages build, syntax and Chromium; inspect screenshots when available; verify no extra grid rebuild or frame work. Draft until green. Next R4d frame scheduling/invalidation/observer ownership.
