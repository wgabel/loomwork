# Agent skills and persistent project memory

These tools are for developing Loomwork, not runtime dependencies of Loomwork or its end users. They do not appear in the GitHub Pages build. Existing Loomwork-local design skills remain in place.

## Installed in the repository

The exact upstream Find Skills, Superpowers skill library and generated Codex-compatible Impeccable skill directory are checked into `.agents/skills/` at the pinned revisions in `docs/agent-skill-sources.json`. This is a real vendored skill installation, including supporting references and scripts, rather than a local paraphrase. Preserve upstream licenses; see `.agents/vendor-licenses/` and the Find Skills folder. The source manifest records the pinned upstream paths; update deliberately and review the diff.

| Tool | Repository entry point | Role |
| --- | --- | --- |
| Find Skills | `.agents/skills/find-skills/SKILL.md` | Discover relevant skills and assess suitability, source, permissions and dependencies. |
| Superpowers | `.agents/skills/using-superpowers/SKILL.md` | Plan, debug systematically, test first where practical, review, verify before declaring complete. |
| Impeccable | `.agents/skills/impeccable/SKILL.md` | Shape, critique, audit and refine UI with actual visual verification where possible. |

Codex and other compatible agents can discover repository-local skills after opening/reloading the project. GitHub-only agents must read the actual SKILL.md and its references directly when native invocation is unavailable. Some upstream capabilities rely on shell, subagents or other host tools; do not pretend those ran when unsupported.

### Find Skills

Read the skill when a specialized need, skill discovery request or missing capability arises. First check existing Loomwork and installed skills to avoid duplication. On an authorized terminal, search using the pinned upstream CLI version:

```sh
npx --yes skills@1.10.1 find "canvas accessibility"
npx --yes skills@1.10.1 find "playwright visual regression"
```

Search results and popularity are not sufficient assurance. Inspect source and license, pin revisions, review scripts and permissions, and obtain approval before adding further third-party skills. Do not auto-update or execute arbitrary downloaded packages in CI.

### Superpowers

Start nontrivial work with the relevant process skill, not code. Use brainstorming for genuinely new features (build on decisions already supplied rather than repeatedly asking the same questions), writing-plans for implementation steps and acceptance checks, test-driven-development for behavior changes, systematic-debugging for failures, requesting/receiving-code-review for review, and verification-before-completion before claiming success. Use subagent-driven-development or executing-plans when appropriate and supported. Keep plan proportional to task size; direct requests and repository requirements take precedence.

The repository includes the complete upstream `skills/` directory, not the native marketplace plugin/hooks. For hosts where native plugin lifecycle integration is wanted, use the official Codex Plugins marketplace (search Superpowers) or Claude Code's official marketplace. Do not double-load the same skills from both locations. For repository-only agents, reading the vendored skills is the supported path.

### Impeccable

The generated `.agents/skills/impeccable/` directory includes upstream references, helper agents and launchers. Read the upstream skill and appropriate playbook. The root `PRODUCT.md` and `DESIGN.md` are already populated from approved Loomwork context; do not erase them or invent new user requirements during init. `docs/design/DESIGN.md` and the project context remain the detailed design authority.

For UI work, prefer relevant operate/shape, quieter/distill, critique, audit, adapt, polish or animate guidance. Follow the project cognitive accessibility contract. Assess before editing; verify rendered desktop and mobile outputs if possible. If the launcher is unavailable, read the project docs and relevant references directly and disclose the missing execution.

The bundled launcher may download an executable engine on its first run; review the upstream scripts and trust requirements before running. Telemetry is disabled in the committed project config. Automatic edit hooks are deliberately **not enabled** in the repository: they execute outside ordinary model-command approval and require host trust. If the user wants those hooks, use the official installer from the project root on the intended host:

```sh
npx impeccable install --providers=codex,claude --scope=project
```

Review installed hook commands, decline telemetry, then reload the agent and approve hooks only if wanted. In Codex this is done via /hooks when the host supports it. The upstream installer can update installed files; review changes against the manifest and do not silently commit unpinned versions. The committed skill payload is already installed; this additional native installer is optional.

## Claude-Mem: host activation required

Upstream: https://github.com/thedotmack/claude-mem . This is not a Markdown-only skill. It captures agent-session observations via agent-specific hooks, stores and retrieves memory through a local worker and supported inference provider, and can optionally use cloud sync. It must be installed and configured on each relevant actual agent host, rather than the public app or a transient GitHub-only environment.

On the computer/agent host where you use Codex or Claude Code, run:

```sh
npx claude-mem install --setup browser --runtime worker
```

Select the relevant agent integration(s) in the setup UI. Choose the desired inference provider and local memory/cloud sync yourself; do not authorize an account, upload historical conversations, subscribe, enable cloud sharing or choose a paid plan on the user's behalf. For confidential client work, evaluate what the observer/inference provider receives, access controls and storage policy before enabling capture. Local storage does not necessarily mean inference is local. Follow the upstream setup instructions, finish onboarding, reload the agent, and check:

```sh
npx claude-mem doctor
```

Validate with a harmless synthetic project note in one session, then retrieve it in a fresh session. Do not report memory as working merely because the package or a hook manifest exists. The GitHub connector cannot install on your PC or configure the host worker and account. **At repository installation time, Claude-Mem itself is not activated or verified.**

## Durable repository memory for every agent

Host memory is useful but cannot be the sole source of truth: agents working in different environments may not have access to one another's local memory.

- `docs/PROJECT_CONTEXT.md`: durable product rationale, user requirements, approved interactions and implementation baseline.
- `docs/SESSION_HANDOFF.md`: short, current engineering status and next action; updated by each substantive implementation or review session.
- Architecture, roadmap, design docs, code and tests: canonical technical evidence; keep them consistent with changes.

At session start read these files and check git/PR/CI state. If Claude-Mem is actually available, search the relevant project history and verify against source. At session end record consequential decisions, changed files, actual verification, unresolved risks and the next step. Do not log raw private prompts, credentials, actual employee records, client meeting notes or sensitive material in the public repo. Do not dump the memory database into Git. Update product context only for enduring decisions, not every transient event.

## Official upstream sources

- [Find Skills / Skills CLI](https://github.com/vercel-labs/skills)
- [Superpowers](https://github.com/obra/superpowers)
- [Impeccable](https://github.com/pbakaus/impeccable)
- [Claude-Mem](https://github.com/thedotmack/claude-mem)

These are third-party tools. The repository copies are pinned, and their file integrity was checked against upstream Git blob hashes. This does not constitute a security audit or execution verification of the tools themselves.

## Specialist layout and simulation skills

- `physics-tuning`: read before designing or changing numerical motion, fixed-step scheduling, damping, collision handling, sleeping or stall recovery. Use the engine-neutral principles in its timestep reference; the Godot/Unity examples are reference only, not runtime requirements. Loomwork R01/R02 and its bounded painted-motion policy take precedence over game-time fidelity.
- `node-link-and-diagram-layout`: read before choosing or changing a graph layout policy. Classify graph topology and intended reading task, use the matching layout family, separate placement, routing and overlap removal, preserve stable order and pins, verify real marker/label geometry. Required shared mobile and operational-workspace references are vendored in `.agents/references/foundations/` to preserve upstream relative paths. Optional adjacent skills are not installed; consult their pinned upstream sources only if needed. No graph library or game engine is installed by these skills.
- Both are pinned in `docs/agent-skill-sources.json`. Read the relevant references directly when native skill invocation is unavailable. The upstream physics license and notice are preserved; OpenAI's plugin declares MIT in its manifest (preserved alongside standard license text and attribution). No executable code, hooks or installer scripts are added. Property-based-testing is also vendored, without adding a testing-library dependency.

## Property-based testing

Read `.agents/skills/property-based-testing/SKILL.md` before planning or changing mathematical solvers, deterministic geometry, numerical integration, serialization or state-machine invariants. Consult its generation, review and failure-interpretation references. For canvas motion, test finite coordinates, bounded per-painted-frame movement, exact pins, rigid group offsets, unaffected nodes, deterministic executed steps, constraint residuals and bounded termination across generated valid inputs. Use deterministic seeds, preserve minimal counterexamples, and complement generated cases with ordinary regression and visual browser tests. Do not equate random testing with proof. Respect the skill's dependency approval rule: no fast-check or other PBT library has been installed. Attribution: Trail of Bits, upstream pinned revision in source manifest; unmodified materials under CC BY-SA 4.0, license retained in .agents/vendor-licenses/property-based-testing-LICENSE.
