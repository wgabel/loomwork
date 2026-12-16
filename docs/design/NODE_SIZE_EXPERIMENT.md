# Node size experiment — 2026-12-12

Exploration only. In the existing public node-physics laboratory, use circle radius to encode the total number of structural descendants (including hidden children). Use one rule, no strategy selectors. Keep identity color, existing arcs, labels, pin/drag behavior and production settings unchanged. The user has also identified rigid inherited dragging as a separate unresolved issue; this experiment does not address it.

- World radius = 12 + 52 × (1 − 1 / cubeRoot(1 + descendants)). A leaf is 12; branches grow smoothly toward 64. No dependence on absolute depth, visible count, zoom or work/notes. Count is already indexed by Organization.
- Use this world radius in the lab force adapter so the actual collision envelope accounts for the tested marker size. For the visual marker, allow a screen-space cap at 130% of the world radius rather than the old depth-specific cap, preserving relative sizes on zoom-in. No production cap or default body-size changes. No change to force coefficients.
- Keep the existing lab fixture and controls. Selection displays the exact descendant count as verification; no permanent counts or new labels across the graph.
- Acceptance: same-size subtrees at different depths look equally large; folded/unfolded size unchanged; leaf minimum; monotonic bounded curve; same geometry for rendering and picking; existing pin/drag functional checks still pass on desktop and touch. No additional performance study requested.
- If approved after visual testing, decide separately whether/how to promote this rule, including how sizes animate on structural edits. Do not mix it with task load, activity or hierarchy depth.

Target: `src/node-physics-lab/index.html`. Existing lab bookmark remains valid. The experiment is not a production feature until approved.
