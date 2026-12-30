# Star System Implementation Plan

> **For agentic workers:** built in one session by `superpowers:executing-plans`. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the player picks the first planet, and each one after an explosion, on the map of a random star system.

**Architecture:** what a kind of planet does is data in `src/data/kinds.ts`. `src/world/system.ts` makes a system from its number. The state stores the system in `journey`. `choose_planet` is a command, accepted only when the countdown is over. The map is a React screen, and `src/app` gives it a function that draws a planet.

**Spec:** [../specs/2026-12-30-star-system-and-research-design.md](../specs/2026-12-30-star-system-and-research-design.md), slice 1

## Global constraints

- Rules 1 to 11 of `AGENTS.md`. Save version 10. No new library.
- Ordinary planets are exactly those of today: the same number gives the same ground and ore.
- `new Simulation({ seed, map, rules: 'journey' })` without a system goes on giving that planet, as an Ordinary one.

## Review focus

- A scar and a Demon Engine with the same middle must not replace each other: scars get a middle no building can have.
- Four crystal and four grave fields must fit on every planet, also between lava.
- The Gate must find room on a Quiet planet, where only 15 tiles are corrupted.
- Closing the page before choosing must neither lose the game nor choose by itself.
- A version 9 save during its countdown must open and reach the map.

## Tasks

- [ ] **1. Kinds.** `PLANET_KINDS` in `src/shared/planet.ts`; `KINDS`, `perTile(kind, item)` in `src/data/kinds.ts`; `engineReach(completed, kind)`. `generateWorld(seed, planet, map, kind)` gives `kind` and `scars` and doubles distant fields. `Fields` and `Planet` follow the kind. Tests: `tests/unit/kinds.test.ts`.
- [ ] **2. Systems.** `makeSystem(number)`, `systemAround(seed, place, look)`, `starOf(number)` in `src/world/system.ts`. Tests on 300 systems: six kinds once each, six different numbers and names, every planet can be made, a Gate fits. `tests/unit/system.test.ts`.
- [ ] **3. State, command, saves.** `journey.system`, `journey.at`; `choose_planet { planet }` with `not_leaving`, `not_a_planet`, `planet_gone`; `depart(state, planet)`; migration 9 to 10; checks in `openSave`; `carryOn(planet)` in the keeper.
- [ ] **4. Screens.** `src/ui/StarMap.tsx` for the menu, after the farewell, and to look at in a game; `src/game/planetDisc.ts` draws the planets.
- [ ] **5. Words.** Guide, manual, `GAME_DESIGN`, `SIMULATION`, `ARCHITECTURE`, `LORE`, `ART_DIRECTION`, `ROADMAP`, `DECISIONS`.
- [ ] **6. Checks.** Everything in `DEFINITION_OF_DONE.md`, the test player on all six kinds, the scripted game with the mouse, and a look at each screen.
