# Proposed design tokens v0.1

These values are a starting direction, not implemented CSS. Verify contrast of actual rendered pairs and adjust before shipping. Centralize semantic tokens in CSS and expose a shared palette to canvas via a presentation adapter; do not import CSS or visual data into the domain.

| Token | Value | Role |
|---|---|---|
| surface.canvas | #10151E | Main graph |
| surface.panel | #171E29 | Navigation and inspector |
| surface.control | #202A39 | Input and neutral control |
| surface.hover | #304158 | Interactive hover |
| border.subtle | #2A3444 | Nonessential separation |
| border.control | #65758B | Essential control boundary |
| text.primary | #E2E8F0 | Main text |
| text.secondary | #9AA8BB | Secondary text |
| accent.selection | #8EAFFF | Selection and focus |
| accent.action | #A9C1FF | Primary action fill, dark text |
| status.success | #64D8B0 | Success with label/icon |
| status.warning | #F3C879 | Warning with label/icon |
| status.error | #FF9CA6 | Error with label/icon |

Type: system-ui sans, 13–14 px default controls, 14 px reading, 12 px supplemental metadata, 16–18 px panel heading; 1.4–1.5 line-height for reading. Avoid tiny low-contrast labels and artificial all-caps. Numeric measurements may use tabular figures.

Spacing: 4, 8, 12, 16, 24, 32 px. Control radius 6 px, popover radius 10 px; avoid rounded boxes around every group. Controls target 32–36 px on desktop, 44 px preferred for touch. Focus outline 2 px with clear contrast and no clipping. Use consistent SVG icon weight; pair unfamiliar icons with names.

Canvas entity type colors and semantic status colors are separate systems. Never reuse a branch color to mean error or permission. Selection adds outline and accessible state, not just hue.

The first shell implementation centralizes these semantic values in src/styles.css. CanvasRenderer consumes them via src/presentation/theme.js at startup. Entity branch palettes remain in projection modules for a later semantic palette review. No external fonts or UI framework added.

Identity palette: src/presentation/entity-colors.js is the single deterministic source for graph and breadcrumb colors. Existing branch defaults remain for uncustomized roots; explicit colors override and inherit down the organization or project hierarchy unless a descendant has its own override. Use default removes an override. Breadcrumb text uses the regular text token and a colored dot/underline; status is conveyed independently through shape/marks and text. Do not equate identity color with status. User-selected colors can have low contrast; labels and selection cues remain independent.
