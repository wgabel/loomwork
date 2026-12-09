# Loomwork — hard product requirements

This is the normative cross-cutting product contract. Feature lists, implementation choices and roadmaps are separate. It applies to every new feature and every modification to an existing one.

## Purpose

Loomwork is a visual external memory system. It enables users to recognize, recover and navigate context rather than having to remember where information is stored.

## R01 — Context and predictability

Every interaction must preserve the user's understanding of what is happening, where they are, what changed and how the resulting state relates to the prior state. Stable identities, recognizable spatial landmarks, selection, relationships and meaningful visual context must survive operations wherever possible.

## R02 — Observable state transitions

Every user-visible action that changes spatial position, size, visibility, camera, arrangement or navigation context **must have a perceptible, continuous transition period**, normally implemented through animation. Do not instantly replace a displayed layout with its calculated destination.

- Start from the actual displayed state, not the previous intended endpoint. A new action interrupts and retargets from the current frame.
- Preserve entity identity and context. Reveal new elements from their contextual anchor; move existing elements along continuous paths; remove elements through a contextual exit rather than disappearing without explanation.
- Move only what needs to move. Keep unaffected landmarks stationary during expansion and collision correction. Animation does not justify unnecessary rearrangement.
- Animate automatic placement, collision correction, reset/unpin, keyboard nudges, focus, camera fit and changes caused by data edits or synchronization. Direct manipulation follows the pointer without artificial delay; any automatic correction after release transitions from the displayed drop position.
- Reuse the established transition machinery. Calculate the target separately from the rendered state. Never substitute a second ad-hoc frame loop or a direct scene replacement for an existing visible spatial transition.
- Respect reduced-motion settings. Where spatial travel is suppressed, preserve context and communicate the change clearly without forcing motion. First paint (no previous visible state) and ordinary continuous direct manipulation are not artificial waiting periods.
- Commit valid domain changes independently of animation completion; visual transitions explain state, not authorize it.

### Acceptance

For every relevant changed interaction, identify the previous displayed state, the intermediate state and the settled destination. Normal-motion tests must verify actual intermediate rendered positions or visual states, not just final coordinates, a CSS duration, or a transition-running flag. Check interruption/reversal, touch and mouse, reduced-motion behavior, unchanged landmarks and idle settling. Record limitations and actual verification evidence. Endpoint-only geometry tests do not establish this requirement.

A feature that functions correctly but jumps unexpectedly is not accepted. The exact animation duration, renderer, layout algorithm and visual style are implementation decisions, not hard requirements.

## Scope of this contract

Other feature and engineering contracts remain in PRODUCT.md, AGENTS.md and docs/PROJECT_CONTEXT.md. This document distinguishes the governing product requirements from the list of individual features. Changes to requirements require explicit user agreement.
