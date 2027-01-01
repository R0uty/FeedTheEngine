# The planet as a ball, and a landing place of your own

**Status: approved by the owner on 2026-12-30.** What of it is built is in [ROADMAP.md](../../ROADMAP.md#the-ball-after-milestone-9-asked-for-by-the-owner).

## Intent

The owner, 2026-12-30: the planet should be 3D inside the game itself, so that it can be spun around, and the player should choose where to land.

**Decided by the owner**
- The factory stands on the ball itself. This replaces decision 131 (flat factory, globe only from afar).
- The land that can be built on is a belt around the planet, with a wild cap at each pole.
- After trying the trial: go on with it.

Everything else below was proposed here and approved as a whole, with Phaser replaced and twice as many crystal fields and mass graves. The owner asked for this before playing the star system and the Research Lab to their exit criteria. Those stay open and do not block this.

## Goals

- One continuous view, from a single conveyor to the whole planet, without a switch between two pictures.
- A conveyor can run around the planet and into itself.
- Where to land is a real choice, with reasons that are told before landing.
- Everything the game can do today still works, with the same artwork.

**Not goals:** building on the poles, buildings with real height (since 2027-01-01 [they have it](2027-01-01-raised-buildings-design.md)), a free camera, frozen planets in a journey, any change to recipes, costs or stages.

**It has failed if** building is less exact than today, if a planet offers a landing place where the game cannot be finished, or if an old save no longer opens.

## Approaches

| | What | For and against |
|---|---|---|
| **A belt (chosen)** | One grid of squares that meets itself. Tiles look smaller towards the poles, but stay square | No seam. All artwork fits, as north is always up. A quarter of the ball cannot be built on |
| Six faces | A cube blown up into a ball | Nearly all of it can be built on, but nothing fits at eight corners, and painted buildings would lie sideways |
| Flat ground, better globe | Spin the globe only from afar | Least work. The owner wants to build on the ball |

## The belt

- **384 tiles around and 124 from north to south:** 47,616 tiles, against 48,300 on a round map today.
- A tile at the edge of the belt looks 64% as large as one at the equator. In the rules, all tiles are equal: a conveyor there is just as fast.
- **The rules know only the grid.** Column 0 lies beside column 383. Distances, power poles, corruption, sight, conveyors and hints all take the shorter way around. North and south end as the map ends today. Latitude and longitude exist only in the picture, because sine and cosine may differ between browsers and rule 2 asks for the same result everywhere.
- **The caps** are molten rock on a planet of ash, and ice on a green one. They are drawn by a shader and need no pictures from Astra. The land frays into lava or water before the edge, so the border looks natural.

## Choosing the place

1. The star map chooses the planet, as now. "Land" becomes **"Approach"**.
2. The planet fills the screen. The player drags to spin it and uses the wheel to come closer. Ground, lava and old corruption can be seen. Ore cannot, as finding it is part of the game (decision 129).
3. Where the pointer is, the outline of the Engine shows whether it can land there. If not, the reason is given in words. The rules are in `docs/GAME_DESIGN.md`, "A belt around the planet".
4. The first click marks the place and tells what it is like. "Land here" decides, or another click marks another place. "Back" returns to the star map.
5. **"Choose for me"** marks a good place. Keyboard: the arrows move the marker, Enter marks and lands.

It is the same after a departure. Time stands still until the landing.

### What makes places differ

| Told in words | From | What it means |
|---|---|---|
| Nearest crystal | in sight, near, far, very far | Needed from stage 5. Usually 26 to 65 tiles |
| Nearest mass grave | the same words | Needed from stage 7 |
| Room | open, some lava, tight | How far conveyors must go around |
| Old corruption | none near, near | Only on Rich and Scarred planets. Slows machines, but the Gate can stand on it |

No direction is given, only how far. So the choice matters, and there is still something to find.

### More crystal and graves

A ring is longer than a disc is wide. With two fields of each, as on an ordinary planet today, the second one would usually lie 104 to 185 tiles from the landing. Today none is further than 56 (crystal) or 84 (graves). So the belt gets twice as many:

| Kind | Crystal fields | Mass graves |
|---|---|---|
| Ordinary, Rich, Quiet | 4 (today 2) | 4 (today 2) |
| Crystal | 8 (today 4) | 4 (today 2) |
| Burial | 4 (today 2) | 8 (today 4) |
| Scarred | 8 (today 4) | 8 (today 4) |

They are spread evenly around the planet. All else about the kinds stays, and "twice as many as elsewhere" stays true. Distances in tiles, for one place in ten / half / nine in ten / the worst:

| | Nearest | Second |
|---|---|---|
| Four fields | 26 / 43 / 65 / 153 | 57 / 79 / 105 / 206 |
| Eight fields | 23 / 34 / 51 / 89 | 36 / 51 / 68 / 113 |

The worst places are told as "very far", and "Choose for me" never picks them.

### Always playable

- **The planet does not depend on the place,** except for the first four ore fields. These are laid around the landing by today's rules: iron 17 to 20 tiles away, the others 18 to 27, one on each side. Other basic fields that would lie within 48 tiles are left out. The player never saw them, so nothing seems to move.
- **A place is allowed** if the Engine and the Core have free ground, all four first fields fit, the middle of old corruption is at least 26 tiles away, and at least two crystal fields and two mass graves can be reached over land, each with at least half of it left after the landing.
- **What lies under the Engine, the Core or the first four fields is lost.** The owner changed this on 2026-12-31. Before, crystal or a mass grave under any of these refused the place. A refusal on open ground gave hidden fields away.
- **At least 15% of the belt is allowed,** and at least 10% on Scarred planets. Where lava leaves less, the planet is made again with less of it, as the generator does now.

Measured with a sketch of this generator, 150 planets for each kind, one tile in 16 judged as a landing place. The middle planet offered 16 to 18%. All reached 15% but Scarred ones: 24 of 150 did not. **Measured again on 2026-12-31:** all of 1,000 Scarred planets reached 10%, if each amount of lava gets two arrangements of fields and corruption. So they keep eight fields of each. Making a planet takes about 1 ms and judging it about 10 ms.

A first idea, to leave all ore where it falls, offered only 1 to 3%, and nothing at all on some planets.

## Moving and building

- **Drag with the middle button, or WASD:** the ground moves under the pointer and the planet turns. There is no edge in the east or west.
- **Wheel:** without steps, from twice today's normal size to the whole planet, towards the pointer.
- **From afar,** once a tile is smaller than 8 pixels, tools rest. A left drag spins the planet, and a click goes to that place. The hint line says so.
- **North is always up.** Close to the ground, the view stops at the edges of the belt.
- **Tilt:** straight down at first, as today. Two keys tilt the view up to 35 degrees, to look towards the horizon. The trial showed that painted buildings look flat beyond that. "Calmer effects" does not change it.
- **Building** works as now, also across the point where the grid meets itself and while tilted. The pointer finds its tile on the ball.
- **Light:** even close by. From afar one side lies in the night, where the Engine, fires and lava glow.
- The dark that nobody has explored lies on the ball as it does now on the ground.
- **At the end** the same ball breaks up. The cracks begin at the Engine, wherever it stands.

## Older games

- They keep their flat map, square or round, exactly as it is. Nothing is moved.
- A journey that is under way lands on a ball after its next departure.
- Linked games and Rime stay flat.
- A system number gives the same names and kinds as before, but the ground of its planets is new. This changes no game that has begun.

## Technical shape

**One new renderer in place of Phaser.** This needs the owner's word, as Phaser is part of the agreed stack.

- Phaser has no way to bend its pictures over a ball. It can make room for drawing code of our own, but then all of the drawing would be ours anyway: ground, buildings, items, light and dark. Phaser would only be the frame around it.
- So one renderer of our own in WebGL 2 draws both. Flat and ball differ only in where a point of the map lies on the screen. The trial has the core of it in about 250 lines. The game gets about 1.5 MB smaller to load.
- **If the owner wants to keep Phaser,** the ball is drawn by our own code inside it, and Phaser goes on drawing the old flat maps. It works, but every new building and effect then has to be made twice.
- The price: `WorldScene` and six files around it, about 1,500 lines, are rewritten. This is the riskiest part, so it comes first and alone.

**In the simulation**
- `MapKind` gets `belt`. A small `Grid` in `src/world` answers what depends on the shape: neighbour, distance, inside, and one name for each tile. Everything that now computes with `x` and `y` asks it.
- The state stores the landing place. The commands `land` and "new game" carry it. The generator takes it as an input.
- Noise repeats every 384 tiles. This needs scales that divide 384, so the numbers for lava and rock shift a little.
- The save version rises to 12.

**The ground** is drawn in one pass that looks up the tile for each pixel, as the globe does now. Buildings, items and lights out of view are left out. Both matter without a graphics card: there the trial, which does neither, ran at 29 frames a second with bare ground and at 10 to 15 with a factory.

## Slices

**0.** The trial in `trial/` is deleted. It was never committed.

**1. The new renderer.** The game looks and plays as it does today, without Phaser. **There is no ball to see yet.**
- Screenshots of the same saves before and after look alike, and every browser test passes.
- The benchmark is no slower than now, with and without a graphics card.

**2. The ball.** Belt, landing, camera, dark, farewell and star map, all at once, because half of it cannot be played.
- On 300 systems, every planet offers at least the share above, with old corruption, and holds all fields that its kind promises.
- The test player that only follows the guide leaves each of the six kinds from "Choose for me", and from the worst allowed place that the tests find.
- A conveyor around the planet carries items without losing any. Power, corruption, sight and hints are tested across the meeting point.
- The scripted game with the mouse chooses a place, lands, and builds across the meeting point.
- Determinism and saving hold. Saves of version 11 and older open on their flat maps.
- It can be used at 1024 x 640 with the largest interface.
- The manual and the hints explain landing and moving.

**Exit:** the owner has chosen a place, built around the ball, and says whether the choice mattered.

## Calls made here, for the owner to check

1. Phaser goes. **This is the one that needs a clear yes.**
2. **Twice as many crystal fields and mass graves on every kind of planet.** This changes the balance: there is more of both, but further apart.
3. The first four ores always lie near the landing. The choice is about crystal, graves, room and corruption.
4. How far crystal and graves are is told before landing, but not where.
5. Tilt is allowed up to 35 degrees.
6. Older games stay flat.

**Left to the builder:** names, keys for the tilt, the exact words and limits for near and far, what the caps look like in detail, and the order of work within a slice.
