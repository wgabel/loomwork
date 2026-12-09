# R4d2 — Shared browser viewport observation

Reuse the existing DOM adapter module for browser-specific observation. Keep viewport geometry, retargeting, rendering and folder policy with current adapters.

1. Test first in test/viewport-observers.test.js using fake observer constructors and native EventTarget; verify initial resize, actual target filtering, motion preference invalidation, optional layer-position policy, active panel guard and disposal. Confirm RED. Extend existing Chromium scenario with draw-count instrumentation after each layer settles (outside timed benchmarks), requiring no Canvas2D redraws across a bounded idle sample.
2. Add observeViewport in existing dom.js; accept canvas, surface, panels, reducedMotion, resize, invalidate, optional onPositionChange and shouldInvalidatePanels. Register ResizeObserver, one MutationObserver for panels and optional surface, transitionend (surface only) and media change; call initial resize and return cleanup. Preserve current per-adapter panel and position policies, no new event bus. Keep the existing reduced-motion media query instances and direct camera/resize policies.
3. Replace duplicated wiring in main.js and AtlasMap. Install once after controls and pointer bindings. No new RAF, renderer, dependency or CSS.
4. Verify full Node/benchmark/build/syntax/Chromium, including actual idle sample counts and screenshots. Idle sample measures drawing, not system CPU. Local execution unavailable; CI is authoritative.
Next R4e: reduce composition-root responsibilities, then R5 boundary/reachability enforcement.
