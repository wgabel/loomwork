# Canvas UX

At overview zoom the user should distinguish organization groups and scope. At intermediate zoom expose departments and teams; at detail zoom reveal people, labels, work and links. Density is a function of zoom and available viewport, not a fixed always-on label count.

Use semantic labels and consistent symbols for entity types; keep selection visible independently of color. Include a clear current scope and orientation affordance. Avoid label collision and line tangles; prioritize selected, focused and nearby entities. Provide a keyboard-accessible tree/list route to all essential actions. Use shared entity IDs across projections; no duplicate model per view.

Do not force a renderer rewrite without measured evidence. Keep scene generation, spatial index, camera, rendering and input distinct. Reuse prepared buffers, batch styles, cull offscreen nodes and preserve idle behavior. Test touch, narrow canvas, 1k/10k nodes, expansion/collapse, interrupted view morph, long labels and external clusters when implemented.
