# R3a — Shared project and work-item queries

Goal: consolidate actual repeated facts in work-query.js, atlas-layout.js and atlas-controller.js, retaining short canvas names vs full inspector paths and all geometry/order. No generic query registry, no new dependencies, no persistence change.

1. Test first in test/work.test.js: shared projectProgress(items), entityPathLabel(org,id), describeWorkItem(org,item); compare against existing describeWork and buildProjectMap facts, including empty projects, status update, dependency state, full path vs short name and immutable original. Confirm RED absent exports.
2. Extract those helpers into existing work-query.js. describeWork reuses them without changing its returned shape. buildProjectMap reuses projectProgress for already fetched items; keep direct short name lookups and isBlocked there (do not compute full paths/dependency descriptions for all canvas nodes). AtlasController reuses entityPathLabel and describeWorkItem for selected entity details. Do not change project map geometry, colors, assignment order/cap or UI copy.
3. Run all existing CI checks and compare benchmark/screenshot evidence when available. No merge before green. Document actual evidence, remaining risks. Next separate R3b: efficient authoritative move eligibility and bounded link search.
