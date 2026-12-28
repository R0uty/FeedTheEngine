# Feed The Engine: agent instructions

Spec version 2 (2026-12-28). Supersedes `archive/spec-v1/`.

Build a serious PC-style automation game that runs in a desktop browser. Production chains and logistics are the game. The Engine is its goal and must be present from the first playable build.

## One home per fact

| Fact | Canonical file |
|---|---|
| Rules, stack, boundaries | `AGENTS.md` |
| Milestones, scope, progress | `docs/ROADMAP.md` |
| Layers and their interfaces | `docs/ARCHITECTURE.md` |
| Tick, state shapes, belts, power | `docs/SIMULATION.md` |
| Resources, recipes, buildings, costs, progression | `docs/GAME_DESIGN.md` |
| Completion checklist | `docs/DEFINITION_OF_DONE.md` |
| Visual rules | `docs/ART_DIRECTION.md` |
| Setting | `docs/LORE.md` |
| Decisions and open questions | `docs/DECISIONS.md` |

Reference the canonical file instead of restating it. If two files disagree, the canonical one wins: fix the other in the same change.

## Non-negotiable rules

1. **`src/simulation`, `src/world` and `src/data` import no Phaser, React or DOM API.** Otherwise the simulation cannot be tested headless or moved to a worker. A lint rule enforces this.
2. **The same initial state and the same commands at the same ticks give identical state.** A test compares state hashes. Saves, bug reports and balancing depend on it.
3. **No `Math.random`, `Date` or `performance` in simulation or world code.** Randomness comes from the seeded generator stored in the state.
4. **The simulation changes only through commands and ticks.** React and Phaser send commands and read read-models. They never write state.
5. **Simulation state is plain JSON-serializable data.** `load(save(state))` equals `state`, tested from Milestone 2.
6. **Content is data.** Resources, recipes, buildings and Engine stages live in `src/data`, validated by Zod. No machine code branches on a specific resource ID.
7. **Items are never created or lost silently.** Every item is extracted, crafted, carried, stored, consumed or refunded, and a test accounts for them.
8. **React does not re-render on every tick.** HUD data is published at most 5 times per second.
9. **No fake functionality.** No decorative conveyors, placeholder numbers shown as real, or buttons that do nothing.
10. **One milestone at a time.** Do not start the next until the current exit criterion is met.
11. **The universe is original.** No Warhammer 40,000 factions, characters, terms, symbols or artwork, and no close imitations.

## Stack

These versions were confirmed to work together in Milestone 0 (2026-12-28), except that Zod is installed but not used yet and idb is not installed. `package-lock.json` holds the exact ones. If an upgrade is incompatible, use the newest version that works and record it in `docs/DECISIONS.md`.

| Purpose | Package | Version |
|---|---|---|
| Runtime | Node.js | 22 |
| Language | typescript (strict) | 6.0 |
| Rendering | phaser | 4.3 |
| UI | react | 19.3 |
| Build | vite | 8.4 |
| Styling | tailwindcss | 4.3 |
| UI state | zustand | 5.1 |
| Validation | zod | 4.6 |
| Unit tests | vitest | 5.1 |
| Browser tests | @playwright/test | 1.66 |
| Local saves (from Milestone 4) | idb | 8.0 |
| Lint / format | eslint / prettier | 10.17 / 3.10 |

Use npm and commit the lockfile. Add no other runtime dependency without an entry in `docs/DECISIONS.md`.

The commands are listed in `README.md`.

## Out of scope unless the owner asks

Multiplayer, accounts, cloud saves, a backend, mobile or touch layouts, combat, advertising, and anything in Milestones 7 to 10.

It has failed, even if it works, if it plays like an idle game, if the Engine is only a quest panel, or if throughput is decided by anything other than the factory the player built.

## Working loop

1. Read the files your task touches and the canonical docs behind them.
2. For anything substantial, state the plan and acceptance criteria first.
3. Make the smallest coherent change. Leave unrelated systems alone.
4. Run the checks in `docs/DEFINITION_OF_DONE.md`.
5. Update the canonical docs in the same change.
6. Report what changed, what was verified and how, and what remains. Say plainly what was not run.

Make routine technical decisions yourself. Ask the owner before changing game design, layer boundaries or a numbered rule. If the spec contradicts itself, say so, propose a fix and record the outcome.
