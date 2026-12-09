# R3b — One authoritative move eligibility rule

Goal: remove the inspector's duplicate descendant/root rule without introducing repeated ancestor walks on large or deep forests.

Design: extend the existing immutable Organization index with DFS entry/exit intervals, derived during iterative root traversal. A node's subtree occupies one contiguous interval; canMoveTo retains existence, non-root and same-root checks and excludes the source interval in O(1). Keep records, child order, roots, depth, command semantics, storage and UI unchanged. No recursion, no public index API or new module. Inspector calls existing canMoveTo for all candidate eligibility; preserve current parent first, search ordering and 30-option bound. Reuse entityPathLabel for returned paths only.

Tasks:
1. Add tests in test/generic-hierarchy.test.js and test/inspector.test.js: independent path-based reference parity for all pairs (including multiple roots, invalid IDs, non-topologically ordered records and post-move aggregates), deep-chain no-ancestor-walk check, inspector delegates to domain and preserves current parent/order/bounds. Verify RED for repeated path walk and duplicated discovery.
2. Replace existing breadth-first validation traversal with iterative DFS enter/exit frames; maintain root/depth caches and existing unreachable-cycle rejection. Index interval start/end; reuse existing canMoveTo at command and discovery sites. Avoid changing get/values/children ordering or returning new mutable state.
3. Run full Node, benchmark, Pages and Chromium CI; compare timings with prior run, no machine-independent timing gates. Review code and record observed verification. Collaboration-link bounded search remains a separate UI slice.

Acceptance: identical move acceptance against independent ancestor reference; no path traversal per eligibility check; deterministic bounded choices; deep chain construction without stack overflow; no new dependencies or public data/schema changes. Local checkout unavailable, CI evidence only.
