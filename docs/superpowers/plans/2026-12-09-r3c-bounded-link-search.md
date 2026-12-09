# R3c — Bounded collaboration-link search

Goal: replace unbounded collaboration target options with the existing parent-search interaction. No new framework, CSS, storage schema or relationship semantics.

- Test first: 10,000+ eligible nodes, max 30 results and path materializations, case-insensitive search beyond initial page, selected target retained, linked/wrong-root endpoints excluded, command parity and empty eligible set. Verify RED.
- Extend Organization with canLinkTo using the same existing pair and endpoint validation as construction. Keep ID collision validation separate and preserve duplicate/cross-root rejection. Reuse an indexed pair set, not a scan per candidate.
- Extract parent discovery's bounded choice loop into a local function in entity-inspector.js; both parent/link search call it, return existing labels and stable IDs, current eligible selection first. Existing linkCandidates becomes the first bounded page; findLinkTargets(query,include) provides search.
- Reuse the native search/select behavior via a small helper in existing dom.js, used by parent and collaboration controls; preserve labels, keyboard semantics, selected value, read-only and pending guards. No new CSS. Add search label "Find link target". Keep link action explicit.
- Browser: extend actual SQLite-backed link save scenario; additional 10k editable browser fixture using intercepted transport and real executeWorkspace command boundary (not a large SQLite persistence test), verify bounded option count, keyboard selection, retained target, saved link and exclusion after save. Capture desktop/mobile evidence if available.
- Run all CI; review diff and record actual evidence. No merge before green. Local checkout unavailable, native Impeccable launcher not run; use project design guidance and CI screenshots. 
