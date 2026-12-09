# R4b — Shared scene/index ownership

Goal: extend existing ViewportRuntime to own the current scene and matching spatial index for every canvas; no new renderer or framework.

- Test first in test/folder-viewport.test.js: independent viewport scene state, default grid on settled scene, reset clears both, camera changes preserve index identity; explicit borrowed moving indexes from real SceneMorph and BranchDrag, live queries and restored grid after cancel. Verify RED.
- Add private scene/index fields, getters, and setScene(scene,index) to ViewportRuntime. Null clears both; omitted index builds SpatialIndex once at an explicit settled-scene install. A supplied index is borrowed, not rebuilt. Keep navigation, selection, projection destination and layout policies in callers.
- In main.js remove independent scene/index variables; read viewport.scene/index and use setScene for settled, morph and drag states. Preserve existing index build points, including restoration after cancelled drag; do not cache by scene identity because geometry can mutate.
- AtlasMap uses the same runtime; preserve public scene getter and selection invalidation on scene replacement, clear both on reset. No changes to camera, timing, folder scroll, renderer, or hit tolerance.
- Run Node tests, benchmark, Pages build, syntax and Chromium; compare actual screenshots/performance when available. Keep draft until green. Next R4c shared picking algorithm with per-layer eligibility/tolerance, then frame lifecycle. Local execution unavailable.
