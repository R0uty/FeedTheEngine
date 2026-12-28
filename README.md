# Feed The Engine

**THE ENGINE MUST BE FED.**

A desktop-first browser factory game in an original grimdark science-fiction setting. You are the Overseer of an abandoned manufactorum. You extract, transport and process resources to feed an enormous machine whose purpose nobody knows.

```text
extract -> transport -> process -> feed the Engine -> unlock -> expand
```

**Status:** Milestone 0, the development foundation. There is no gameplay yet: the app shows a placeholder cog driven by the simulation clock, and a pause button. Next is Milestone 1 in [docs/ROADMAP.md](docs/ROADMAP.md).

## Getting started

Needs Node.js 22.13 or newer.

```bash
npm ci
npx playwright install chromium
npm run dev
```

| Command | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint, including layer boundaries, and Prettier check |
| `npm run format` | Format the code |
| `npm test` | Unit tests |
| `npm run test:e2e` | Browser test against a production build |
| `npm run build` | Production build in `dist/` |

## Reading order

1. [AGENTS.md](AGENTS.md): rules, stack and boundaries
2. [docs/ROADMAP.md](docs/ROADMAP.md): milestones, exit criteria and the current task
3. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): layers and how they communicate
4. [docs/SIMULATION.md](docs/SIMULATION.md): tick, state, belts and power
5. [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md): resources, recipes, buildings and progression
6. [docs/DEFINITION_OF_DONE.md](docs/DEFINITION_OF_DONE.md): what a finished change satisfies
7. [docs/ART_DIRECTION.md](docs/ART_DIRECTION.md) and [docs/LORE.md](docs/LORE.md): for visual, audio and writing work
8. [docs/DECISIONS.md](docs/DECISIONS.md): what was decided, why, and what is still open

`archive/spec-v1/` holds the original specification. It is superseded.
