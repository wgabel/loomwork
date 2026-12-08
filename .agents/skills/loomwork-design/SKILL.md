---
name: loomwork-design
description: Mandatory design workflow for Loomwork UI, UX, canvas, inspector, accessibility, motion, and interface review tasks.
---

# Loomwork design workflow

1. Read AGENTS.md, docs/architecture.md, docs/design/DESIGN.md, and the relevant design documents.
2. Select the local skills below by task; use all relevant disciplines for a comprehensive audit.
3. Identify the user task and affected surfaces; inspect current implementation before changing it.
4. Write a compact direction with acceptance criteria. For a requested review, return findings without editing implementation.
5. Apply shared tokens and presentation primitives, keeping domain and CLI independent. Do not add a framework just for styling.
6. Verify with npm test, npm run benchmark, and npm run benchmark:browser when applicable. Capture actual desktop/mobile screenshots and test keyboard, reduced motion, long names, error recovery, and 10k nodes when available. Mark unavailable checks explicitly.
7. Update design documents for intentional changes; report evidence and remaining gaps.

## Routing

| Task | Read local skill |
|---|---|
| New view or component | ../loomwork-visual-direction/SKILL.md and ../loomwork-design-system/SKILL.md |
| Motion, canvas, gestures | ../loomwork-motion/SKILL.md |
| Existing UI polish | ../loomwork-polish/SKILL.md |
| Whole-interface audit | ../loomwork-interface-review/SKILL.md plus every relevant discipline |
| Accessibility or final review | ../loomwork-web-guidelines/SKILL.md |

All local skills are reviewed project-authored adapters, not full upstream installs. Do not execute upstream scripts or auto-update pinned references.
