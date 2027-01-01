# Roadmap

**Current: [The ball](#the-ball-after-milestone-9-asked-for-by-the-owner). Both slices are built: the new renderer, and the ball itself (2027-01-01). Its exit criterion is open: the owner has not yet chosen a place and built around the ball.**

**[The first departure](#the-first-departure-after-milestone-9-asked-for-by-the-owner) is built (2026-12-29). Its exit criterion is open: the owner has not yet played it to the first explosion. So are those of the star system and the Research Lab. The owner asked for the ball before playing them, and they do not block it.**

**Milestone 9 was built on 2026-12-28. The exit criteria of Milestones 7 to 9 are met by scripted games with the mouse. Nobody has played any of the three by hand. The exit criterion of Milestone 6 is still open: it needs a new player who gets to the last stage without help. Of the three players the fun gate of Milestone 2 asks for, one has played: the owner, who found it fun and started Milestone 4.**

Milestones 0 to 6 are the game. Milestones 7 to 10 are expansions, started only if the owner decides the core is fun, as for Milestones 7 to 9. Meet each exit criterion in the running game before starting the next.

## Milestone 0: Foundation (done)

**Objective:** a working development environment with the layer boundaries enforced.

**Acceptance criteria**
- The app shows a Phaser canvas under a React HUD.
- The stack in `AGENTS.md` is installed with versions confirmed to work together.
- A minimal simulation ticks at 20 per second. The HUD shows the tick count and has a working pause button, proving the UI to clock to HUD path.
- The command queue exists. A headless test applies a trivial command, including while paused.
- The factory clock pauses when the tab is hidden.
- Lint fails if `src/simulation`, `src/world` or `src/data` imports Phaser or React, and this was tried.
- One Vitest test covers the clock, including the 10-tick cap. One Playwright test loads the app, sees the tick advance and pauses it.
- README lists the commands.

**Non-goals:** terrain, placement, buildings, saves, art, empty folders for later systems.

**Verify:** `npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build`

**Exit:** all of the above pass from a fresh clone after `npm ci` and `npx playwright install chromium`.

## Milestone 1: The World (done)

- 256 x 256 map with terrain and placeholder deposits
- Camera pan, zoom and bounds
- Placement preview, rotation, rejection reasons, selection, removal
- Belt drawing by dragging
- Phaser 4 check: 10,000 moving sprites on the map, frame rate recorded

**Exit:** at every zoom level, the highlighted tile is the one under the pointer, and a 50-tile belt line with corners can be drawn without misplacement.

## Milestone 2: The First Foundry (built, fun gate open)

- Iron deposit, Extractor, Conveyor, Furnace, iron plate recipe
- The Engine with stage 1, fed by belt
- Speed controls: 1x, 2x, 4x
- Machine inspector with the reason a machine is stopped
- Serialization, determinism and item-accounting tests

**Exit:** a player builds ore to plates to Engine from an empty map and completes stage 1. The tests in `SIMULATION.md`, apart from power and splitters, pass.

**Fun gate:** the owner and at least two other people play it. Record in `DECISIONS.md` whether they wanted to keep building. If not, fix that before adding content.

## Milestone 3: Industrialisation (built)

- Remaining resources, recipes and buildings from `GAME_DESIGN.md`. Furnaces switch recipe when empty
- The Core and construction costs
- Splitters, junctions and power
- Engine stages 2 to 4
- Production statistics

**Exit:** stage 4 is completed from a normal start without developer tools. The no-dead-end invariant is tested. The benchmark in `ARCHITECTURE.md` is run and recorded.

## Milestone 4: Persistence (built)

- IndexedDB, manual save, load, rotating autosave
- Save versions, migrations, recovery from a corrupt save

**Exit:** a stage 4 factory survives a browser restart and continues identically. A deliberately damaged save falls back to the previous one.

## Milestone 5: Grimdark World (built)

- Original sprites for everything in Milestones 2 and 3
- Animation, smoke, sparks, lighting, sound, volume settings

**Exit:** no placeholder art remains, and the benchmark still meets its targets.

## Milestone 6: The Feeding (built, exit criterion open)

- Insight, technology tree and building gates
- Crystal, the Deep Extractor and further Engine stages
- A short guided start and basic settings

**Acceptance criteria**
- Buildings and recipes open as in the tables of `GAME_DESIGN.md`. What is not open can neither be built nor chosen, and the interface says so.
- A test proves that every stage can be reached without spending Insight, and that all Insight together buys everything.
- Each technology changes production as stated, in a headless test.
- Crystal can be reached on every tested map, and the ground of older saves is otherwise unchanged. Saves of version 1 open with the unlocks and the Insight of their stages.
- Crystal, Resonator, Deep Extractor and both new Engine stages have art and sound.
- The guide leads a player who only follows it, and disappears when switched off. Settings survive a reload.
- A scripted game with the mouse reaches the end of stage 6.

**Exit:** a new player gets from start to the last stage without help from the owner.

**Decision point:** release a free web demo, continue, or stop.

## Milestone 7: Infernal Industry (built)

- Mass graves, Soul Essence, Soul Forges, Refined Essence, Soulsteel
- Infernal power with its own generators, poles and networks
- Engine stages 7 to 9 and two technologies

**Acceptance criteria**
- The numbers are those of `GAME_DESIGN.md`. Every stage can be reached without Insight, and all Insight buys everything.
- The two kinds of power never mix: a shortage in one leaves the other alone, and each generator refuses the other's fuel.
- Graves can be reached on every tested map, and the ground of older saves is otherwise unchanged. Saves of versions 1 and 2 open, and a finished one continues at stage 7.
- The guide leads through the new stages.
- All new items, buildings and stages have art and sound. The dead are treated as paperwork, without gore.

**Exit:** a finished game of Milestone 6 is played to the end of stage 9 without developer tools.

## Milestone 8: Demon Engines (built)

- Fettered Cores, the Maw, the Demon Forge and the Ward, which is the [Blight Beacon](#corruption-is-good-after-milestone-9-asked-for-by-the-owner) now
- Corruption that spreads around Demon Engines and changes how fast machines work
- Engine stages 10 to 12 and two technologies

**Acceptance criteria**
- The numbers are those of `GAME_DESIGN.md`. Every stage can be reached without Insight, and all Insight buys everything.
- Demon Engines work without power, eat only while they work, and cannot be switched off. Everything they eat is accounted for.
- Corruption spreads, stays and recedes as described, is the same for the same commands, and survives saving while it spreads. The Ward needs infernal power for what it does.
- A Maw fits on every kind of deposit on every tested map. Saves of versions 1 to 3 open, and a finished one continues at stage 10.
- The guide leads through the new stages. A test player who only follows it finishes them.
- Corruption can be seen on the ground, and its reach while placing a Demon Engine or a Ward. All new items, buildings and stages have art and sound.
- The benchmark still meets its targets, also with Demon Engines, Wards and corruption.

**Exit:** a finished game of Milestone 7 is played to the end of stage 12 without developer tools.

## Milestone 9: Rime (built)

One new planet with a complete loop, instead of several with less.

- A frozen planet with a dead Engine, Still Iron and Awakened Iron
- The landing, Barge Pads and barges between the planets
- The cold and the Heater
- Engine stages 13 to 15 and two technologies

**Acceptance criteria**
- The numbers are those of `GAME_DESIGN.md`. Every stage can be reached without Insight, and all Insight buys everything.
- Both planets work at the same time, whichever is in view. Items, power, corruption and the Core of one never appear on the other, except by barge, and everything is accounted for.
- The landing leaves enough at home to go on, and the way to Rime can never be lost.
- The cold stops ordinary machines and nothing else, unless one burning Heater covers them.
- Still Iron can be reached on every tested map, and the ground of older saves is unchanged. Saves of versions 1 to 4 open, and a finished one continues at stage 13.
- The guide leads through the new stages. A test player who only follows it finishes them.
- Rime, its buildings, items and stages have art and sound. Each planet keeps its own view.
- The benchmark still meets its targets.

**Left out:** further planets, combat, random disasters, passengers.

**Exit:** a finished game of Milestone 8 is played to the end of stage 15 without developer tools.

## Own planets and a start menu (after Milestone 9, asked for by the owner)

- Every new game gets a planet of its own from a random number, and a Rime to go with it
- Round planets in space, with different kinds of ground and ore
- A menu before the game: Continue, New game, Load, Settings

**Status: built 2026-12-29.** Round planets were played to the last stage by the test player that follows the hints, not yet by a person.

**Acceptance criteria**
- Games saved before this open on exactly the ground they were built on.
- The same planet number gives the same planet. Planets differ at a glance.
- On hundreds of planets: the first iron can be led to the Core with the starting stock, everything the Engine asks for can be reached over land, a Maw fits on every kind of deposit, and Rime has what it should. The guide leads to the end on planets of every kind.
- Nothing can be built beyond the edge, and the edge looks like the edge of a planet.
- Nothing runs or is saved before the player has chosen in the menu. The way back to the menu saves the game first.
- Starting other games never costs the last autosave of an earlier one, up to five games back.
- The benchmark still meets its targets, also on the planet with the most lava.

## Globe and fog of war (after Milestone 9, asked for by the owner)

- Zooming out past the last step in a game shows the planet as a turning globe, made from its real map. The menu showed it too until it got a painted picture
- What lies far from the centre is hidden until something is built near it

**Status: built 2026-12-29.** Played to the last stage by the test players only. Whether exploring is fun, and the distances, have to be judged by a person.

**Acceptance criteria**
- The same planet number gives the same globe. With calmer effects it stands still. There is no new library.
- Zooming in again returns to the place that was in view. Nothing can be built by accident while the globe is shown.
- At the start, the Engine, the Core and all four first ores can be seen, on every planet. Ore that was never in sight is never shown or named.
- Nothing can be built on ground that was never in sight, and the reason is given. What was in sight once stays so, also after demolishing and loading.
- The guide leads to the last stage on planets of every kind, and says where to explore when something was not found yet.
- Older saves open, with the surroundings of all their buildings in sight.
- The benchmark still meets its targets. Without a graphics card, the fog costs at most 2 ms per frame.

## Painted pictures (after Milestone 9, asked for by the owner)

- Pictures made by ChatGPT Astra for the start menu and the panels of the interface
- A green look for about half of all new games, chosen by the planet number (owner)
- Painted buildings from the pack "Infernal Foundry", with frames made from one to three pictures each, and conveyors laid from parts of them
- Painted items, ore, corruption, and ground for Cinder and Rime, from the second pack

**Status: built 2026-12-29.**

**Acceptance criteria**
- The menu shows the painted Engine at every size of the window, without the globe (owner). What a planet is like stays there in words. The globe in the game stays.
- All text in the menu and in the panels stays easy to read, also at the largest interface size, in a small window and with calmer effects. Nothing lies on the corners of a frame.
- One command turns a delivered pack into the files of the game, and for all but ground, menu and panels `npm run art` after it. Another picture needs one more line.
- No picture of the menu, the panels or the ground weighs more than 400 KB. The sheets with the buildings weigh 18 MB together, 4 MB more than before. And no file holds data about who made it where.
- Frames take no longer than before, with and without a graphics card.
- The same number gives a new game the same look every time, about half of them green. The menu says so in words. Rime looks as before.
- The ground and ore of every number are what they were. On a green planet water takes the place of lava, by the same rules, and nothing calls it lava or glows.
- Games saved before keep the look they had, also if a new game with their number would be green.
- Painted buildings stand exactly on their tiles. A stopped machine looks stopped, every level of a Storage and every stage of the Engine can be told apart, and smoke, light and wires start where the picture has them.
- Conveyors join without a gap in every shape and direction, and show which way they lead, also where nothing lies on them.
- No two items look alike on a conveyor at half size. Ore covers every tile of its deposit and shows no grid.
- `npm run art` draws all sheets again without the packs.
- Water, shore, moss and rock can be told apart at every zoom and with calmer effects, and from ground that was never in sight.

## The manual (after Milestone 9, asked for by the owner)

- Pages in the game that explain the loop, the stages of the Engine and every tool, opened from the menu and during a game. This is not the tutorial of Milestone 10

**Status: built 2026-12-29.**

**Acceptance criteria**
- The menu has an item for it, and so does the bar at the top of a game. It opens and closes with the mouse and with the keyboard.
- Every building that can be built has a page with its picture, what it is for, how to use it, and its key, cost, size, power, recipes and when it opens. So has demolishing. A test fails if a building has none.
- Every number, cost, recipe and unlock on it is worked out from `src/data`.
- What is not open yet is shown, with what opens it.
- It is easy to read at 1024 x 640 with the largest interface, and at every larger size. The index stays in reach while a page scrolls.
- In a game, Esc closes it and leaves the tool in hand. The arrow keys scroll it. All other keys go on working.
- It loads only the pictures of the page that is open. There is no new library, and the simulation is unchanged.

## The first departure (after Milestone 9, asked for by the owner)

Slice 1 of three. The approved design is in [superpowers/specs/2026-12-29-planet-journey-design.md](superpowers/specs/2026-12-29-planet-journey-design.md).

- A new game is a journey over two planets, with stages 1 to 6 on the first and 7 to 12 on the second
- Ore runs out, and the Engine corrupts its planet
- The Demon Gate, its cargo, the overload, the countdown and the end of a planet

**Status: built 2026-12-29, exit criterion open.** A scripted game with the mouse and the test player that follows the hints have played it to the end of stage 7. Outside the tests kept here, the test player also got to the end of stage 12 on three planets. No person has played it yet.

**Acceptance criteria**
- A scripted game with the mouse plays from a new Cinder until its fields run out, through the Gate, to the end of stage 7 on the second planet.
- With every field empty and no more than the starting stock, a player can still finish stage 6, build the Gate and leave. A test proves it for the test player, which pays for no conveyors.
- Everything is accounted for through an explosion. Determinism, and saving and loading, hold at every moment of the countdown.
- The departure can be undone by loading, or the game says beforehand that it cannot.
- A save from before plays on unchanged, by its old rules.
- The guide leads through the Gate and the departure, and the manual explains both.
- With calmer effects, a planet ends without flash or shaking.
- The benchmark still meets its targets.

**Exit:** the owner has played from the landing to the first explosion, and says whether they wanted to go on.

**Waiting for that:** Rime in a journey, with stages 13 to 15.

## The star system (after Milestone 9, asked for by the owner)

Slice 1 of three. The approved design is in [superpowers/specs/2026-12-30-star-system-and-research-design.md](superpowers/specs/2026-12-30-star-system-and-research-design.md). Slice 2 is [the Research Lab](#the-research-lab-after-milestone-9-asked-for-by-the-owner), slice 3 frozen planets.

- A star system from a number, with one planet of each of six kinds
- The player chooses the first planet, and the next one after each departure

**Status: built 2026-12-30, with its pictures.** The owner has not played it yet.

**Acceptance criteria**
- The same number always gives the same system. On 300 systems every planet can be made and holds all fields that its kind promises.
- What makes a planet better or worse is shown before landing, and worked out from the values that the game uses.
- The test player that only follows the guide leaves each of the six kinds, and finishes stage 12 on each as the second planet.
- A page closed at any moment of a departure, also on the map, gets there again.
- A journey saved before there were systems goes on, and chooses its next planet on the map.

**Exit:** the owner has chosen two planets, and says whether the choice mattered.

## The Research Lab (after Milestone 9, asked for by the owner)

Slice 2 of the same design.

- Three records, the Research Lab, and a tech tree with 16 technologies in place of Insight and its shop
- Older games keep what they bought, and get sets of records for the Insight they had left

**Status: built 2026-12-30, with its pictures.** The owner has not played it yet.

**Acceptance criteria**
- Every stage can be reached without research, on every kind of planet, by the test player that only follows the guide.
- Every record is accounted for, also when a Lab is demolished in the middle of a set. Determinism, and saving and loading, hold.
- What was found out about a technology is kept after another choice, a departure and a reload.
- A scripted game with the mouse builds a Lab, feeds it and chooses technologies in the tree.
- The tree shows what each technology costs, needs and changes, from `src/data`, and can be used at 1024 x 640 with the largest interface.
- Saves of version 10 and older open with their technologies and their credit.
- The benchmark still meets its targets.

**Exit:** the owner has researched something in a journey, and says whether the Lab was worth its ore.

## The ball (after Milestone 9, asked for by the owner)

The approved design is in [superpowers/specs/2026-12-30-planet-as-a-ball-design.md](superpowers/specs/2026-12-30-planet-as-a-ball-design.md).

### Slice 1: the new renderer

- A renderer of our own in WebGL 2 in place of Phaser. The game looks and plays as before, and there is no ball to see yet

**Status: built 2026-12-31, not yet seen by the owner.** The game draws itself with the new renderer, and Phaser is gone. Both criteria below are met: pictures and tests on 2026-12-31, with a whole game and a journey played by a script with the mouse, in six parts, four of them from prepared saves, and every run of the benchmark faster than every run before (the figures are in [ARCHITECTURE.md](ARCHITECTURE.md#performance-targets)). The last review of the whole branch is done, and what it found is fixed.

**Acceptance criteria**
- Pictures of the same saves before and after look alike, and every browser test passes.
- The benchmark is no slower than before, with and without a graphics card.

### Slice 2: the ball itself

The plan is in [superpowers/plans/2026-12-31-planet-as-a-ball.md](superpowers/plans/2026-12-31-planet-as-a-ball.md), approved by the owner on 2026-12-31.

- A belt of land around the planet, with a wild cap at each pole
- The player chooses where to land
- Camera, dark, farewell and star map on the ball

**Status: built 2027-01-01, exit criterion open until the owner has played it.** A script with the mouse chose a place, landed and built across the line where the grid meets itself. Another left a ball from a prepared save and landed on a second one. So no script has played one game from the first landing on a ball to the second. The test player that follows the guide has done that without a picture. No person has played it yet.

**Acceptance criteria**
- On 300 systems, every planet offers at least the share of landing places that the design asks for, with old corruption, and holds all fields that its kind promises.
- The test player that only follows the guide leaves each of the six kinds from the place that "Choose for me" marks, and from the worst allowed place that the tests find.
- A conveyor around the planet carries items without losing any. Power, corruption, sight and hints are tested across the line where the grid meets itself.
- A scripted game with the mouse chooses a place, lands, and builds across that line.
- Determinism, and saving and loading, hold. Saves of version 11 and older open on their flat maps.
- It can be used at 1024 x 640 with the largest interface.
- The manual and the hints explain landing and moving.

**Exit:** the owner has chosen a place, built around the ball, and says whether the choice mattered.

## Corruption is good (after Milestone 9, asked for by the owner)

The approved design is in [superpowers/specs/2027-01-01-good-corruption-design.md](superpowers/specs/2027-01-01-good-corruption-design.md).

- Machines and Research Labs work faster on corrupted ground. The Ward becomes the Blight Beacon, which spreads corruption
- Two technologies, the kinds of planets, the place that is chosen for the player, hints and the manual follow from that

**Status: built 2027-01-01, the size of the bonus to be decided by the owner.**

**Acceptance criteria**
- Each rule is tested, also with a building that is only partly on corrupted ground, with a Beacon without power, and with saves of every older version.
- No item is created or lost.
- The test player that follows the guide leaves every kind of planet, and the times to each stage are compared with those before.

**Pace.** Minutes of the test player that follows the guide, on three planets of each kind (systems 1 to 3), from the place that the game chooses. It carries items without conveyors and builds close to the Engine, so a person probably gains less.

| Kind | Stage 6 before | Stage 6 now | With a bonus of 25% | Without a bonus | Left before | Left now |
|---|---|---|---|---|---|---|
| Ordinary | 76 | 55 | 58 | 56 | 102 | 78 |
| Rich | 78 | 51 | 51 | 53 | 101 | 73 |
| Crystal | 80 | 55 | 58 | 60 | 103 | 75 |
| Burial | 78 | 57 | 61 | 60 | 101 | 74 |
| Quiet | 72 | 52 | 52 | 53 | 99 | 74 |
| Scarred | 80 | 55 | 62 | 60 | 104 | 73 |
| All | 77 | 54 | 57 | 57 | 102 | 75 |

Stage 6 comes 30% sooner on average, and 35% on Rich planets. Most of that is not the bonus: without any, stage 6 still comes 26% sooner on average, and 32% on Rich planets, as corruption no longer halves the speed of machines.

The owner keeps the bonus at 50%.

**Exit:** the owner has played a planet with it.

## Buildings with height (after Milestone 9, asked for by the owner)

The approved design, with its steps and what has to hold at the end, is in [superpowers/specs/2027-01-01-raised-buildings-design.md](superpowers/specs/2027-01-01-raised-buildings-design.md).

**Status: built 2027-01-02, all six steps.** The figures are in [ARCHITECTURE.md](ARCHITECTURE.md). While the view moves, a few single points still shimmer: at most about 150 in one frame, of the 920,000 on a screen of 1280 x 720, and up to about 50 with flat buildings.

**Exit:** the owner has played a planet with it.

## Expansions

| Milestone | Contents |
|---|---|
| 10: Commercial Release | Balancing, full tutorial, store or web release, privacy requirements |
