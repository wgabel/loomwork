# Loomwork engineering contract

**Mandatory product gate:** read [REQUIREMENTS.md](REQUIREMENTS.md) before any feature change. Context and predictability, including a continuous visible transition for every discrete spatial change, are hard acceptance requirements. A passing endpoint test is not sufficient. The normative requirements supersede older feature-level motion guidance.

Read [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md) first for the complete product direction, user requirements, approved interactions, implementation history and unresolved work. Then read docs/architecture.md and docs/roadmap.md before changing features. The context handoff records a dated baseline; verify current code and CI rather than assuming its implementation status is still current.

- Keep domain rules independent of browser, UI, transport and persistence. Use explicit types/contracts (JSDoc in the dependency-free first slice) and stable opaque IDs; never encode business rules in rendering.
- Keep generic node containment separate from work assignment and other relationships. A canvas projection is not a database.
- Modules have one reason to change. Depend on narrow interfaces at boundaries; prefer composition and pure functions. Do not introduce a framework, plugin framework or abstractions without a concrete need.
- Keep rendering, scene construction, spatial queries, camera and user interaction separate. Never attach a DOM element to every graph node. Never recompute layout while panning or zooming.
- Reuse shared UI and commands; do not introduce predefined semantic node types or fixed hierarchy depths in Structure. Do not use global mutable state.
- Layout and data generation must be deterministic. Benchmark before changing render technology. Canvas2D is a baseline, not a guarantee of performance.
- Test invariants, invalid input, camera math, scene generation and interaction regressions. Run npm test and npm run benchmark; report actual results, never assume success. Keep CI green before merge.
- Keep secrets, actual employee records, access tokens and customer data out of demo fixtures and public deployments.
- Use small reviewable pull requests, update documentation when contracts change, and avoid speculative features. Always open normal (non-draft) pull requests; if a PR is already a draft, mark it ready for review. Report failing or pending checks explicitly rather than using draft status. No production authorization may rely on hidden canvas nodes.

## Mandatory reuse-not-redo gate (2026-12-16)

Before adding or changing any UI action, editor, view, gesture, or persistence flow, identify its existing canonical implementation and **all** entry points. Extend the existing implementation rather than cloning it for the currently requested view. One operation must use the same lifecycle and behavior wherever it starts; only contextual data, layout/visual policy, and genuinely distinct capabilities may differ. Reusing the domain command alone is not sufficient if UI orchestration is duplicated.

If behavior replaces an older implementation, migrate its callers and remove the retired path in the same bounded refactoring slice. Do not leave a second permanent note editor, docked pane, viewport controller, compatibility alias, or duplicate guard merely to make one browser scenario pass. Document intentional differences and test parity across relevant entry points. Preserve existing tested primitives; no new universal framework or wholesale rewrite.

Follow [UI consolidation plan](docs/superpowers/plans/2026-12-16-consolidate-ui-lifecycles.md) before further expansion of editor/canvas features. Update its evidence and acceptance criteria as work progresses.

## Approved visual memory direction (2026-12-10)

Before working on exploration, notes, image persistence, todos or contextual markers, read [Visual memory roadmap](docs/design/VISUAL_MEMORY_ROADMAP.md). It records the user's approved nonredundant information-first design, rich screenshot notes and shared todo identity; it supersedes older ratio-ring/text-first design examples without changing REQUIREMENTS.md.

## Mandatory projection and application boundaries

- Every operation belongs to the application command/query boundary, never to a renderer, DOM handler or CLI parser. All future actions must be callable without a GUI; expose them through CLI and transport adapters with equivalent validation.
- All presentation implementations must consume shared domain/application contracts. Keep stable IDs, selection and containment across projections. View changes must morph geometry rather than replace entities or re-fetch data. Respect reduced motion; measure transition performance on 10k+ nodes.
- Never confuse a named structure node with an authenticated user identity. The local prototype API is not production-ready or authenticated.

- Node inspector actions must be discovered from shared application/domain contracts; reuse one inspector and common controls across all generic nodes. Never duplicate containment rules in presentation code. All mutations must use the same revisioned API as CLI; keep view-specific state out of the domain.

- Expansion, collapse and view changes share the projection transition engine. Preserve stable IDs, animate entering/exiting geometry, respect reduced motion, and avoid rebuilding spatial indexes each frame.

## Mandatory UI/UX workflow

For any UI, canvas, motion, accessibility or interaction task, read .agents/skills/loomwork-design/SKILL.md and docs/design/DESIGN.md before changes. Follow its routing to relevant local skills, and read the appropriate design documents. These project-authored adapters are pinned to reviewed upstream references in docs/design/skill-sources.json; no external scripts or automatic upstream updates. Explicit user requirements and architecture contracts take precedence.

Review actual rendered output when possible, and report source evidence separately from browser/device measurements. UI PRs must preserve headless commands, reusable presentation boundaries, reduced motion, accessibility and large-dataset performance. Do not claim visual validation if only source was inspected. Design-only updates must not deploy the site.


## Cognitive accessibility contract

Loomwork serves users including autistic people and people with cognitive disabilities. Prioritize recognition over recall, context inheritance, predictable spatial landmarks, low information density and semantic zoom before scrolling. Do not treat all entity types as identical card rows. Companies → Projects → History is a stable vertical atlas; separate layer navigation from panning/zooming, retain per-layer camera and selection, make inactive surfaces inert, and respect reduced motion. Provide explicit accessible names, keyboard navigation and contextual text equivalents. Clearly mark examples and never attach fictional history to real data. Consult docs/design/DESIGN.md and the revised roadmap before expanding project management.

## Installed upstream agent skills and session continuity

Read [docs/AGENT_SKILLS.md](docs/AGENT_SKILLS.md) and [docs/SESSION_HANDOFF.md](docs/SESSION_HANDOFF.md) at the start of substantive work. The upstream Find Skills, Superpowers library and Impeccable skill are vendored under .agents/skills (pinned in docs/agent-skill-sources.json), alongside the existing Loomwork-authored design adapters. Invoke or read using-superpowers and the relevant process skill before nontrivial work; use writing-plans, systematic-debugging, test-driven-development, review and verification-before-completion as appropriate. For UI work read Impeccable and the matching reference together with PRODUCT.md, DESIGN.md and the existing Loomwork design skills. Project/user requirements take precedence over generic skill advice. Use Find Skills when a specialized capability is missing; inspect source and ask before adding additional packages. Do not automatically execute installers, downloaded engines or lifecycle hooks in CI. Claude-Mem requires separate host activation and user setup; use repository memory as the cross-host baseline and update SESSION_HANDOFF.md at the end of substantive sessions. Never publish sensitive session or client data. Report unavailable tools, actual test evidence and remaining uncertainty.

## POC schema policy

Structure records have only `id`, `name`, `parentId` and optional `color`. Root, branch, leaf, depth and child count are derived, not semantic types. Every node can contain other nodes and own or receive work. Do not retain obsolete typed schemas, migration adapters or compatibility aliases during this POC unless explicitly requested. Use fresh demo storage instead of destructive migration. Projects and History retain their own meaningful records. Preserve the existing structural root boundary and separate links until the user requests changes to those policies.


## Automated architectural guardrails
Run `npm run check:architecture` before submitting substantive changes. CI enforces static import/re-export resolution, absence of circular module dependencies, inward dependencies from domain/application/infrastructure, and browser isolation from Node-only modules. Keep the existing canvas/presentation collaboration; do not introduce new outward dependencies from domain or application. Reuse an existing implementation first: identify the current owner, extend its narrow contract, and justify new modules or abstractions in the PR. Verify imports and user-facing strings in the actual diff; never rely on broad textual replacements. The static graph is not proof of dead code: inspect dynamic imports, entrypoints, exported symbols, event bindings and tests before removal. Do not waive a check to make CI pass.

## Specialist graph layout and simulation guidance

For graph positioning, layout policies, collision resolution or edge routing, read `.agents/skills/node-link-and-diagram-layout/SKILL.md` and the relevant references. For PD motion, numerical integration, sleep/wake, frame stalls or collision handling, read `.agents/skills/physics-tuning/SKILL.md` and its timestep reference. Apply only relevant engine-neutral guidance, preserve REQUIREMENTS.md R01/R02 and existing architecture; do not install runtime dependencies or execute upstream examples automatically. Combine with Superpowers and Loomwork Motion.

For numerical solvers, geometry, state-machine invariants and serialization, read `.agents/skills/property-based-testing/SKILL.md` and appropriate references. Define meaningful properties and reproducible generated cases, complement with example and rendered interaction tests, and obtain approval before adding any test-library dependency.
