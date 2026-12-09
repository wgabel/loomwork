# R1b — Explicit application command and snapshot contracts

**Goal:** Replace incomplete command annotations with discriminated unions and connect the existing domain, workspace and adapter boundaries using JSDoc. No runtime changes, dependencies or typechecker installation.

**Approach:** Define record/status types beside existing domain implementations; define work commands in work-commands.js and compose them into Command in commands.js. Distinguish normalized snapshots from the looser hydration input (optional/null collections). Preserve the distinction between absent color (no change on update) and null (clear color). Document valid command shape, not an assertion that untrusted HTTP/CLI data has already passed domain validation.

- [ ] Read actual command dispatch, domain records, workspace state, row mapping, CLI and adapters.
- [ ] Annotate existing files only; do not introduce a parallel command registry or runtime validation implementation.
- [ ] Check each command against its handler, compare source with block comments removed to prove executable text is unchanged, and run existing CI (Node tests, benchmark, Pages build, syntax and browser).
- [ ] Record findings and update handoff. Typechecker enforcement and CLI parser narrowing are separate R5 tasks; no claim that checkJs has passed.

**Acceptance:** all twelve command variants have explicit required/optional fields; typed workspace snapshot, hydrate input, revisioned adapter methods, normalized records and work status share their canonical definitions. Existing runtime code, storage schema, API and UI unchanged. Documentation-only annotations do not require a fabricated failing runtime test; existing characterized behavior must still pass.
