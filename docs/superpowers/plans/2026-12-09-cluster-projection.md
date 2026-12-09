# Hybrid Cluster implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans, test-driven-development and verification-before-completion.

**Goal:** Add a compact, stable third Structure projection.
**Architecture:** Pure bottom-up packing returns shared scene geometry and local offsets; reuse prior valid territories on expansion. Existing projection, viewport and manual placement machinery remains authoritative.
**Tech stack:** Existing JavaScript/Canvas2D, Node tests, Playwright.
**Spec:** docs/design/CLUSTER_PROJECTION.md

- [x] RED: add projection tests for geometry, deterministic cold layout, asymmetric expansion, pins, deep/high-fanout and separate persisted preferences.
- [x] GREEN: share scene marker creation; add bounded subtree packing and register Cluster.
- [x] Integrate camera memory and active view layout preferences; add native option; share focus, drag and transitions.
- [x] Extend Node benchmarks and browser smoke/regression tests.
- [ ] Verify final CI and note unmeasured mobile/visual evidence.
