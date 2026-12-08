# Loomwork engineering contract

Read docs/architecture.md and docs/roadmap.md before changing features.

- Keep domain rules independent of browser, UI, transport and persistence. Use explicit types/contracts (JSDoc in the dependency-free first slice) and stable opaque IDs; never encode business rules in rendering.
- Keep organization containment separate from work assignment and cross-team membership. A canvas projection is not a database.
- Modules have one reason to change. Depend on narrow interfaces at boundaries; prefer composition and pure functions. Do not introduce a framework, plugin framework or abstractions without a concrete need.
- Keep rendering, scene construction, spatial queries, camera and user interaction separate. Never attach a DOM element to every graph node. Never recompute layout while panning or zooming.
- Reuse shared UI and commands; add new node types through explicit domain rules and scene styling rather than copy/paste UI. Do not use global mutable state.
- Layout and data generation must be deterministic. Benchmark before changing render technology. Canvas2D is a baseline, not a guarantee of performance.
- Test invariants, invalid input, camera math, scene generation and interaction regressions. Run npm test and npm run benchmark; report actual results, never assume success. Keep CI green before merge.
- Keep secrets, actual employee records, access tokens and customer data out of demo fixtures and public deployments.
- Use small reviewable pull requests, update documentation when contracts change, and avoid speculative features. No production authorization may rely on hidden canvas nodes.
