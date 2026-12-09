# R4a — Shared canvas sizing and camera interpolation

Goal: reuse the existing viewport and camera-motion foundations across Structure, Projects and History without replacing renderers or touching projection semantics.

1. Test first in test/folder-viewport.test.js and test/camera-motion.test.js: shared CSS-pixel/backing-store sizing clamps DPR to 1..2 and dimensions to >=1, rounds backing pixels, avoids resetting canvas when backing dimensions unchanged; shared camera pose interpolation preserves linear translation and logarithmic zoom, endpoints and independent camera instances. Verify RED.
2. Extend viewport-runtime.js with resizeCanvasBackingStore(canvas,width,height,dpr) returning normalized {width,height,dpr}; use it in CanvasRenderer.resize and AtlasMap.resize. Retain the renderer-owned drawing dimensions and ViewportRuntime camera resize behavior, retargeting, invalidation and native folder layout. Do not introduce a second resize observer or new scheduler.
3. Extract interpolateCameraPose(camera,from,target,t) into existing camera-motion.js; reuse in CameraMotion.advance and main.js morph frame callback. Preserve the existing focus/morph easing and durations, cancellation and user manipulation. Do not refit or rebuild index per pan/zoom. Keep scene interpolation separate.
4. Verify full Node/benchmark/build/Chromium CI, including large morph and mobile backing-store checks; compare screenshots and performance against R3/R0 where available. Record exact evidence. No merge before green.
Next R4b: shared scene/index and picking lifecycle, then R4c frame ownership/observers. No universal controller or UI redesign. Local checkout and native Impeccable launcher unavailable.
