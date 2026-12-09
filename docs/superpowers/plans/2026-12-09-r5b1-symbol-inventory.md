# R5b1 — AST symbol and runtime reachability audit

- Verify merged R5a graph and record its actual counts, not inferred module reachability.
- Obtain a short-lived, source-only CI artifact from this repository's audit branch (src/scripts/test/package.json/index.html only; no data, credentials, history, or environment). Remove the temporary upload step before final review. Use existing locally installed TypeScript compiler API, no new project dependencies.
- Parse all JavaScript files with allowJs, inspect AST import/export/alias symbol identities, literal dynamic imports and namespace access. Count references by runtime vs tests/tooling using checker entry closures. Inspect candidate declarations and call sites manually, including CSS/HTML, external API and member usage. No speculative removals.
- Document exact baseline, parser version, method, findings and limitations. Distinguish unused exported bindings from private/local code and test-only exports. If cleanup is warranted, separate behavior-preserving follow-up with TDD and browser verification.
- Compare available R0 and current rendered screenshots separately; report measurable differences, not assumed equivalence. R5b2 test organization; R5c type/CLI contracts.
