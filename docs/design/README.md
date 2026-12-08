# Design skills and documentation

Start with DESIGN.md and .agents/skills/loomwork-design/SKILL.md. Six local adapters are committed directly and readable by repository-aware agents, even if skill auto-discovery is unavailable. Their upstream sources are pinned in skill-sources.json. They are original project guidance, not full copies of upstream packages; no scripts, binaries, hooks, external fonts or runtime dependencies are installed. For full upstream tooling, separately review the relevant pinned repository, license, executable dependencies and installation scope before adding it. Do not run npx skills updates automatically.

Use the master skill for a new task: "Apply loomwork-design to the inspector; read the relevant local skills, inspect the current UI, implement and verify." AGENTS.md requires this automatically for UI work. If using a coding environment that does not discover .agents/skills, read SKILL.md explicitly. No ChatGPT plugin installation is implied.

Audit baseline: audit-2026-12-08.md. Design direction is provisional; source inspection is not a rendered visual audit. No application changes in this PR.
