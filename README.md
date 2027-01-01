# Feed The Engine

**THE ENGINE MUST BE FED.**

A desktop-first browser factory game in an original grimdark science-fiction setting. You are the Overseer of an abandoned foundry. You extract, transport and process resources to feed an enormous machine whose purpose nobody knows.

```text
extract -> transport -> process -> feed the Engine -> unlock -> expand
```

**Status:** the planet as a ball. A new game is a journey: choose a planet of a star system, spin it, and choose where the Engine lands. On the first planet, mine iron, copper, coal, stone and crystal, and build cogs, relays, steel and resonators with power, while the ore runs out and the Engine corrupts the ground around it. After six stages, build a Demon Gate, load it, overload the Engine and leave before the planet is gone. On the second, open the mass graves, forge soulsteel with infernal power and bind Demon Engines that must be fed, up to stage twelve. Games saved before this go on by their old rules, with fifteen stages and a frozen planet reached by barge. Each stage opens new buildings. A Research Lab, fed with records from your factory, finds out technologies from a tech tree, and none of them is needed to go on. The line above the build bar names the next useful step. Everything you build is paid from the Core, so lead a conveyor with iron plates and one with stone there first. The game saves itself every minute and when you leave, in this browser only. Every new game starts in a star system of its own, and you can type in the number of one you know. Only the ground around the start is in sight: build at the edge of the dark to uncover more. The factory stands on the ball itself: go east for long enough and you come back from the west. Zoom all the way out to see the whole planet and spin it. **Saves** at the top has three slots of your own and the save from before your departure, **Manual** explains the game and every tool, **Menu** saves and goes back to the start, and **Settings** has the volume, the size of the interface and more. What comes next is in [docs/ROADMAP.md](docs/ROADMAP.md).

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
| `npm run test:e2e` | Browser tests against a production build. Those of the landing screen look behind it, which only a build for development allows, so they have one of their own |
| `npm run test:playthrough` | Plays a whole game with the mouse, to the end of stage 15, in four parts, and a journey to the end of stage 7 on the second planet, in two. Takes about half an hour, and longer on a busy computer |
| `npm run dev`, then open `/?benchmark=factory` | 1,000 machines and 10,000 moving items, to measure performance. `/?benchmark=belt` is the same on a ball |
| `npm run art` | Draws all pictures of the game again, in about 90 seconds. `npm run art furnace core` draws only those |
| `npm run art:painted <folder>` | Turns a pack of painted pictures into the files of the game. If there are buildings, items, ore or corruption in it, `npm run art` has to follow. Needs ImageMagick |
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
