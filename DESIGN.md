# Loomwork design context

This file is the root design entry point for Impeccable and other UI agents. It records the established direction, not a new redesign. The canonical detailed design is [docs/design/DESIGN.md](docs/design/DESIGN.md); consult [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md) for user requirements and [docs/design/design-tokens.md](docs/design/design-tokens.md) plus actual CSS for token values. Where historic documents differ, the user's latest approved requirements and current code take precedence.

## Visual direction

A calm, dark, technical atlas for operating and recalling professional context. Cartography, scientific diagrams and editorial typography are useful references. Do not copy generic enterprise dashboard conventions. Information should have meaningfully different shapes and stable positions. Use negative space and hierarchy rather than enclosing every item in a card.

## Colors and typography

Use the existing semantic CSS variables in `src/styles.css`, the shared palette in `src/presentation/entity-colors.js` and system-ui typography. Existing tokens distinguish background, surfaces, text, controls, selection and status. Identity colors come from the actual editable entity and its ancestry; status and focus must be recognizable independently of hue. Do not create a separate breadcrumb palette. Keep labels readable and compact.

## Layout and interaction

One canvas-first workspace, quiet top bar with contextual breadcrumbs, vertical labeled layer rail, optional left search/navigation and right contextual inspector. Compressed previous-layer landmarks preserve orientation. No separate Overview button, persistent help text or large top-right control box. Zoom controls are compact and touch-accessible. Progressive semantic zoom precedes scrolling. Keep graph and domain independent; use shared controls, deterministic layouts and bounded labels.

Company/ticket clicks use the same short interruptible camera animation. Drag empty canvas to pan; drag radial organization nodes to move their visual branch, Shift-drag for one node, touch hold for movement. Manual placement never changes reporting relationships. Preserve stable positions, camera and selection. Reduced motion settles without animated travel. See [motion](docs/design/motion-system.md), [canvas UX](docs/design/canvas-ux.md), [interaction patterns](docs/design/interaction-patterns.md) and [accessibility](docs/design/accessibility.md).

## Verification

This is an incumbent design, not a blank slate. For a narrow refinement, preserve the surrounding visual identity and user-approved interaction. Inspect actual rendered output at desktop and mobile sizes when possible; use source/CI evidence separately when not. Prefer Impeccable's operate, quieter, distill, critique, audit, adapt and animate guidance as relevant; never replace cognitive accessibility with decorative ambition.
