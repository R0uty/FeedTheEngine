# The journey: strip a planet, leave through the Gate, blow it up

**Status: approved by the owner on 2026-12-29. Slice 1 is built (2026-12-29). Slices 2 and 3 are not, and wait until the owner has played slice 1.** What is built is described in the canonical docs, which win over this text. The choices made on the way are in `docs/DECISIONS.md`.

## Intent

The owner's idea, 2026-12-29: land on a planet, strip it of resources, corrupt it, feed the Engine and move on to the next one. At the end the Engine explodes the planet. Before that, a new Demon Gate has to be built, which allows the move. The star system will have several planets.

It gives the game a rhythm: arrive, grow, use up, leave. Before, all 15 stages were played at one Engine, and nothing was ever used up or left behind.

**Decided by the owner**
- Knowledge and cargo travel along. Everything else is lost with the planet.
- The present game is spread over several planets. It does not stay as it is with a new ending, and there is no separate mode.

Everything below that is not in this list is a proposal.

## Goals

- The first explosion comes after 6 stages, not after 15.
- A planet visibly and measurably runs out, so that the player has to expand and in the end wants to leave.
- Packing for the journey is a logistics task: conveyors load the Gate, and room is limited.
- The next planet starts faster than the last one, because of what was brought.

## Not goals

- No timer that the player did not start. No combat. Nothing that plays by itself.
- No going back to a planet that was left, and no factories on several planets at once.
- No star map before the loop on one planet has been played and found fun.

**It has failed, even if it works,** if the second planet feels like doing the first one again, or if a player can get stuck on an empty planet.

## Approaches

| | What | For | Against |
|---|---|---|---|
| **A, chosen** | Spread the 15 stages over the planets, each with an Engine and a Gate | The idea is the game itself, and is seen early | The most to rebalance. Barges have no place in it |
| B | Keep the game and add a Gate at the end | The least work and risk | The idea is seen only after everything else |
| C | A mode of its own beside the present game | Safe to try | Two games to balance and maintain |

## The whole journey

| Planet | Stages | New there | Leaves by |
|---|---|---|---|
| 1. Cinder | 1 to 6 | Industry, power, crystal | The first Gate |
| 2. Name open | 7 to 12 | Souls, infernal power, Demon Engines, Wards | A Gate that needs infernal parts |
| 3. Rime | 13 to 15 | Cold, Still Iron, the end of the story | To be designed |

Stages, Insight and technologies stay as they are, 22 Insight in all once slice 2 is there, so no technology is lost. They are counted over the whole journey.

## Slices

Each is planned, built and played before the next one is designed in detail.

1. **The first departure (built).** Everything in the next section. A new game goes from Cinder to planet 2 and plays stages 7 to 12 there. After stage 12 the Engine goes on accepting items, as it does today after the last stage. **Until slice 2, new games do not reach Rime.** They still can in saves from before.
2. **Rime as the third planet,** with coal, crystal and mass graves of its own, since nothing can be sent there any more. Its own design has to settle which Engine is fed there, given that Still Iron comes from the dead one, and how the story ends.
3. **The star system:** a map, a choice between planets, and what makes each worth choosing. Whether there are several stars is open.

## Slice 1 in detail

### Ore runs out

- Every deposit is a **field**: all tiles of one resource that touch. A field holds 100 items for each tile. The smallest first iron field has 36 tiles on the 40 planets measured, so 3,600 ore. Six Extractors empty it in 20 minutes.
- Stages 1 to 6 take 2,650 iron ore, 800 copper ore, 500 crystal and 550 coal, besides what is built and burnt. A whole planet has at least 22,800 iron ore. So the first field runs out on Cinder, and the planet does not.
- **An empty field still gives a tenth of the speed, without end.** That is what rules out a dead end: slow is always possible, stuck never.
- All Extractors on a field share what it holds. The inspector and the pointer show what is left, for example "Iron Ore: 1,240 of 3,600". A machine on an empty field has the status "Field exhausted".
- An empty field looks darker and poorer. A line tells the player when a field in use falls below a fifth, and when it is empty.
- The Maw and technologies that speed up drills empty a field sooner. They do not get more out of it.

### The Engine corrupts its planet

- Its corruption reaches 10 tiles from its middle once stage 1 is complete, and 3 more with every stage after that, so 25 after stage 6. It grows at the usual speed and never recedes.
- The rules are those of today: ordinary machines on it work at half speed, and conveyors, generators and the Core do not mind. Nothing is destroyed. The ore near the Engine lies 17 to 27 tiles out, so the first machines slow down just when the first fields run low. Both push the player outwards.
- It starts from the Engine's stage **on this planet**, so planet 2 begins clean.

### The Demon Gate

- A new building, 6 x 6, opened by stage 6. One for each planet. It can only stand where **all of its ground is corrupted**. This makes corruption something the player wants, once.
- **First it is built up by conveyor,** like a stage of the Engine: 200 steel, 100 resonator and 200 relay. It takes them on every side and refuses anything else.
- **Then it takes cargo:** up to 1,000 items of any kind, on every side. Its inspector lists what is in it. Demolishing it refunds everything to the Core, as for every building.
- Besides the cargo it always takes a **starter kit** from the Core: 500 iron plate, 200 copper plate, 200 steel, 100 cog, 50 relay and 50 stone. These are the amounts of the present landing, and stone for the first Furnaces.

### Leaving

1. When the Gate is built up, the Engine's inspector offers **Overload the Engine**. It is refused while the Core cannot pay for the starter kit.
2. A question names what will be lost and what comes along. The game saves in a place of its own first, so the choice can be undone by loading.
3. A countdown of 60 seconds of game time starts. It cannot be stopped. The factory goes on working and the Gate can still be loaded.
4. The view draws back to the globe. The planet breaks up. "Calmer effects" shows it without flashes or shaking.
5. The new planet appears. Its Engine and Core stand as at the start of a game. The Core holds the starter kit and the cargo.

A summary of a few lines says what the planet gave: ore taken, items delivered, time spent, cargo saved.

### Planet 2

- A round planet, made by the generator there is. Its number follows from that of the first planet, so the same game always leads to the same one.
- Its Engine begins with stage 7. Everything opened before stays open. It is dark at first and lights up over its own stages.
- Stage 12 opens nothing in slice 1. The Barge Pad and the Heater are not in the build bar of new games, and the two technologies that only serve them, Deeper Holds and Banked Embers, are not offered. They cost 4 Insight and stages 13 to 15 give 4, so the sum still comes out even: 18 for 18.

### Saves from before

They go on by the old rules: endless ore, barges, Rime, 15 stages at one Engine. A field in the save says which rules hold. **The price:** the old rules stay in the code and in the tests. Removing them later would be the owner's decision, since it ends those games.

## What this touches

| Part | Change |
|---|---|
| State | Which rules hold, which planet of the journey this is, its first stage, what was taken from each field, the Gate, the countdown. Save version 9 with a migration |
| Planet in play | The new planet takes the place of `planets.home`. There is still only one Engine that is fed, so the renderer, tools and guide keep their view of "home" |
| Simulation | Fields in extraction, the Engine as a source of corruption, the Gate, commands to build up and overload |
| `src/world` | Fields worked out from the map, numbered by their first tile, so a save holds only what was taken |
| Item accounting | A new column: lost with the planet. Extracted + crafted + started = consumed + delivered + spent + present + lost |
| Guide and manual | New hints: a field runs low, build the Gate, load it, leave. Pages for the Gate and for leaving |
| Art | A picture of the Gate, empty and open, for ChatGPT Astra. Until it exists, one drawn in code by the project's own renderer |

It changes three things the canonical docs promise today: that deposits never run out, that Core stock plus buildings never falls, and that both planets always produce. The guarantee behind them, **no dead end**, stays and is tested.

## Done when

- A scripted game plays from an empty Cinder through the Gate to the end of stage 7 on planet 2, with the mouse, like the scripted games of Milestones 7 to 9.
- With every field empty and no more than the value of the starting stock in the Core and in buildings, a player can still finish stage 6, build the Gate and leave. A test proves it.
- The accounting test holds through an explosion, and so do determinism and save and load at every moment of the countdown.
- A save from before plays on unchanged.
- The owner has played from the landing to the first explosion, and says whether they wanted to go on. **Slice 2 waits for that.**

## To be judged by playing

100 items for each tile, a tenth of the speed on empty fields, the reach of the corruption, the price of the Gate, 1,000 items of cargo, the starter kit and the 60 seconds are first values.

## Left to the builder

Names of commands and fields, how the poorer ground is drawn, the key of the Gate, the words of the hints, and the order of work.
