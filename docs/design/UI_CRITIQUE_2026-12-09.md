# Loomwork UI critique — 2026-12-09

⚠️ DEGRADED: single-context (independent subagents and executable Impeccable detector unavailable in this GitHub review environment).

## Method and evidence

Impeccable 4.13.1 `critique` rubric and `audit` guidance, existing PRODUCT.md, DESIGN.md and project requirements; source reviewed at `c116e458cb9a4771dc2660ed728327d87df90094`. Runtime baseline `3a2c7eb34654e662bbc12352a850dbd1fe122bae`. Main [CI 48183890367](https://github.com/wgabel/loomwork/actions/runs/48183890367) and [Pages deployment 48183890339](https://github.com/wgabel/loomwork/actions/runs/48183890339) completed successfully. Reviewed all nine real Chromium screenshots in [artifact 16226868358](https://github.com/wgabel/loomwork/actions/runs/48183890367/artifacts/16226868358): desktop-overview, company-focus, manual-branch-layout, atlas-projects, atlas-history, mobile-320/390 and mobile-inspector-320/390. Desktop screenshot viewport is 1440x900; mobile captures 320 and 390 CSS px wide. These are CI test states, not fresh hands-on interaction or user testing. No new browser interaction, contrast scan, screen-reader test, physical-device test or deterministic detector run in this review. Scores are provisional expert judgments, not WCAG certification. No automated critique-storage slug/overlay/snapshot/trend run; this is a repository Markdown fallback. No prior ignore list applied. No live server started or application code edited.

## Verdict

The canvas is specific to Loomwork: spatial organization, work and time, with continuity and quiet visual treatment. The inspector remains a conventional administration form. The product is neither a failed generic dashboard nor a finished professional memory tool. Retain the atlas; improve recognition, context and action hierarchy. Main risk is cognitive load caused by the surrounding UI and unexplained visual abstractions, not the lack of decorative polish.

## Heuristic scores

| Heuristic | Score /4 | Next-point findings |
|---|---:|---|
| System status | 3 | F04, F11, F13 |
| Match to real world | 3 | F01, F06 |
| Control and freedom | 2 | F07, F08 |
| Consistency | 3 | F02, F07, F10 |
| Error prevention | 3 | F08, F11 |
| Recognition over recall | 2 | F01, F03, F06, F09 |
| Flexibility and efficiency | 3 | F05, F10 |
| Aesthetic/minimalism | 2 | F01, F02, F04, F12 |
| Error recovery | 2 | F08, F13 |
| Contextual help | 1 | F09 |
| Total | 24/40 | Provisional |

## Findings

Severity P1 major UX risk, P2 minor/recoverable, P3 polish. No P0 established in the supported company workflows. The real journal/contact responsibility model is a known feature gap, not evidence that the prototype's synthetic timeline is broken.

| ID | Severity | Evidence and impact | Recommended change |
|---|---|---|---|
| F01 | P1 | Desktop/mobile inspector opens with Name, Save name, Color, Save color, Parent and creation forms. The prominent primary action is administrative rather than remembering a person. See inspector.js and mobile-inspector-390.png. | Default to compact read-only identity and meaningful responsibility/context; one Edit action reveals shared form. Group Add, Move, Color and placement into contextual disclosures. Do not invent responsibilities absent from model. |
| F02 | P1 | Mobile inspector occupies up to 76% of workspace/620px and obscures selected graph; selecting a node opens it automatically. Mobile screenshots show little useful map remains. | Introduce compact peek state for selected identity with deliberate expand/edit; keep selected node visible in unoccluded viewport; easy collapse. Test 320/390 widths and physical touch. |
| F03 | P1 | Mobile overview shows tiny unlabeled nodes and a collaboration line; selected company label is one of few readable names. labels.js radius thresholds hide department/team labels at fit zoom. | Hierarchical label budget: guarantee readable labels for visible top-level company roots first; aggregate distant descendants into meaningful clusters/counts. Fit semantic landmarks, not every raw dot. Keep labels clickable via accessible alternatives. |
| F04 | P1 | Rail labels are positioned left of a 44px overlay button; screenshot manual-branch-layout shows Engineering 2 close to/under Companies. Mobile overview rail overlays organization territory. CSS uses pointer-events:none on label and changes rail top from 50% to 55% by layer. | Reserve a consistent exclusion area for labels and picking/fit, align rail to stable location; make label+dot one hit target. Do not enlarge with heavy permanent box. |
| F05 | P1 | Project layer says edit work through company inspector; selected project has color editing but no direct project/ticket editing. Users must navigate away to create/manage work. | Reuse existing command/query and form primitives inside project context, single contextual Add/Edit action; no new parallel business rules. |
| F06 | P1 | History screenshot at 55.8% shows date labels and unlabeled event dots; meeting names mainly visible in left list. Dates MM/DD and fixed December demo. History click selects but does not center unless double-click or sidebar selection. | Develop recognizable semantic time zoom (month/day cluster labels, event type/short title, detail), explicit locale/year/date context, same click focus behavior; preserve real gaps. Implement actual journal first or alongside this. |
| F07 | P1 | Breadcrumbs and rail support different navigation semantics; org crumb calls focus() which isolates subtree; direct company selection zooms without isolation. Landmarks show selected company even when project scope is cleared. Breadcrumb path can overflow and truncate current name at 320px. | Make scope and selection distinct; preserve explicit ancestor behavior while making return predictable. Show all-projects context consistently; add restorable navigation history and a readable current crumb. |
| F08 | P1 | Manual branch drag automatically pins; reset/unpin exists but no undo stack. Mouse drag on node vs empty canvas changes meaning and there is no visible explanation. | One-step reversible placement (Undo action in transient confirmation); clear feedback on movement/pin/reset and cancel. No permanent help overlay or force simulation. |
| F09 | P2 | Canvas keyboard labels describe gestures, but visual users have no obvious contextual discovery for Shift-drag, touch hold or double click. | Contextual hints in inspector placement disclosure/menu and short action tooltips; do not restore always-visible help text. |
| F10 | P2 | Project/history search list limited to first 30 results, no direct hierarchical keyboard canvas node navigation; company search/reveal and project search/select use different camera paths. | Add clear more-results cue and bounded progressive results; accessible hierarchical selection and consistent reveal/focus semantics. |
| F11 | P2 | Fictional project and history are marked, but real selected organization/project can remain in breadcrumbs while unrelated sample data appears below. | Distinct demo context and real empty state; never imply example meeting is attached to actual ticket/person. |
| F12 | P2 | Repeated 10–13px chrome, fixed 12px canvas font, compressed text via fillText(maxWidth), duplicated hardcoded semantic colors in CSS/renderer, persistent will-change on all surfaces. | Readable label sizing with ellipsis or wrap where appropriate, keep identity palette, consolidate semantic tokens, remove always-on compositor hints if measurement supports; validate at 200% zoom. |
| F13 | P2 | Status text can be low in inspector beneath creation forms; navigation and save errors require reading raw error.message. No durable undo or full navigation history. | Surface feedback near action, keep plain actionable recovery and drafts; do not add distracting alerts. |

## Cognitive load

4 of 8 rubric items provisionally fail at the inspector/overview decision point: single focus, small groups of choices, one decision at a time, and minimal choices. Grouping and hierarchy partially work through panels and headings; working-memory support improved with breadcrumbs; progressive disclosure exists for some work and placement controls but not initial editing. Root inspector presents multiple simultaneous choices (name, color, add department, add external, focus, collapse, work, placement), many unrelated to the user's immediate recall task. The phone view forces a context switch by obscuring the map. This is a risk assessment, not a claim about every disabled user's cognitive abilities.

### Walkthrough risks

- Returning professional: selects a contact to remember responsibilities; sees editing fields instead. No role/responsibility/history yet.
- First-time user: fit view displays unlabeled dots; meaning and manual gestures require discovery.
- Keyboard/low-vision user: labels, accessible rail and search help; no complete semantic node navigation, fixed small type and clipped current breadcrumb need direct testing.
- Interrupted mobile user: inspector obscures map and navigation; draft and placement persistence are partial aids, not full task recovery.

## Technical audit (provisional)

Accessibility 2/4 (semantic canvas alternatives and focus/context gaps); Performance 3/4 (batched canvas and passing regression benchmarks; no new measurements); Theming 3/4 (good core tokens, residual duplicated colors); Responsive 2/4 (mobile shell works in captures but inspector occludes context, rail overlaps map); Integrity 2/4 (atlas coherent, CRUD-heavy inspector and layer-specific behavior). Total 12/20. Detector unavailable, no deterministic findings or certification claimed.

## Strengths

- Stable colored top breadcrumbs, vertical rail and layer landmarks express orientation.
- Distinct project/ticket/decision shapes, chronology and elapsed day spacing establish product-specific semantics.
- Responsive shell, reduced motion, draft guards and manual visual positioning separate from business structure are sound foundations.

## Implementation order

1. Impeccable distill/quieter: inspector becomes a read-first identity/context surface with editing/actions disclosed. Do not add a large new card layout. Compact mobile peek and expand.
2. Impeccable layout/adapt: reserve the rail's true hit/label area; prioritize top-level map labels; validate fit, long names, narrow widths and current breadcrumb.
3. Impeccable clarify/harden: explicit scope versus selection; consistent focus; contextual gesture discovery; undo manual placement; feedback and real empty states.
4. Impeccable shape: actual notes and responsibility data, direct project actions and semantic time zoom. Do not claim real note workflow exists.
5. Impeccable audit/polish: verify on rendered desktop/mobile, keyboard, reduced motion, 200% text zoom, large data and physical touch. Run actual detector when authorized environment permits. Re-score using independent review.

No wholesale restyling. User has explicitly requested quiet canvas, small controls, color-coded contextual breadcrumbs and no persistent help or separate Overview button. The goal is to reduce cognitive effort, not make all information equally small.

## Next decision

Proposed first implementation: read-first inspector and compact mobile peek, followed by overview label/rail spacing. This critique does not authorize changing application code. Questions skipped: findings and priorities provided for user to select.
