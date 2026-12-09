# Product

The governing hard product requirements are in [REQUIREMENTS.md](REQUIREMENTS.md). Feature descriptions and implementation choices below do not replace that contract.

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People coordinating professional work across internal companies, client companies and external service providers, including autistic people and people with cognitive disabilities who benefit from visual, predictable context and low information density. Individual accessibility preferences vary.

## Product Purpose

Loomwork is a visual professional-memory atlas. Help users recognize who is responsible for what, recover their project context, and understand when discussions and decisions occurred without having to recall document names, folders or exact search terms.

## Positioning

One spatial workspace with three vertically ordered layers: Structure → Projects → History. Zoom changes the level of information, not merely its apparent size. Navigation preserves recognizable entities and contextual landmarks rather than replacing context with disconnected pages.

## Operating Context

A professional organization is one example of a structure, not an enforced schema. Users can represent arbitrary hierarchies such as assemblies, topics or workspaces. Users may need to remember contacts and responsibilities at multiple organizations, see participants in projects, and capture multiple meeting notes on some days and no notes on others. Chronology and relationships are more important than a flat list of documents.

## Capabilities and Constraints

The existing dependency-free web prototype has an arbitrary node forest, project/ticket records, context filtering, three atlas layers, animated camera focus, editable identity colors, breadcrumbs and manual radial branch placement. History remains fictional example data. Real journal capture, responsibilities, explicit participants and production security are planned. Use the actual source and current tests to verify status. See [the full product handoff](docs/PROJECT_CONTEXT.md).

No real customer or employee data belongs in public fixtures. The public demo and local API are not production-ready storage.

## Product Principles

- Context is key: inherit and preserve relationships.
- Recognition over recall.
- Zoom first, scroll second.
- Show the appropriate amount of information at the current scale.
- Predictability and easy recovery over unnecessary novelty.

## Accessibility & Inclusion

Make cognitive accessibility part of the default experience. Avoid monotonous rows, large text blocks, nested cards and overwhelming dashboards. Support keyboard navigation and readable text alternatives, accessible names, non-color cues, reduced motion and responsive touch interaction. Preserve selection, stable landmarks and drafts. Motion explains orientation; it must not be required for comprehension.
