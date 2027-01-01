# Game design

All numbers are **starting values for playtesting**, chosen for simple ratios. Change them here and in `src/data` together.

## Pillars

1. **Automation first.** Most play time goes into designing and improving production.
2. **Scale.** A few machines grow into an enormous complex.
3. **Everything feeds the Engine.** Each resource leads to it, directly or through something it demands.
4. **Freedom.** Goals say what to deliver, never how to build it.
5. **Oppressive atmosphere.** The world provides it; the interface stays clear.

## The journey

Every new game is a journey: strip a planet, leave it through a Gate, blow it up, and begin on the next with what was learned and packed.

| Planet | Stages of the Engine | New there | Leaves by |
|---|---|---|---|
| The first | 1 to 6 | Industry, power, crystal | [The Demon Gate](#the-demon-gate) |
| The second | 7 to 12 | Souls, infernal power, Demon Engines, Blight Beacons | Nothing yet: its Engine goes on taking items, without end |

- **The player chooses both planets** from one [star system](#the-star-system). The stages follow the journey, not the planet, so every choice can be finished.
- **The Engine rewards whoever feeds it.** [It corrupts the ground around it](#demon-engines-and-corruption), and machines work faster there. So [ore runs out](#resources) sooner, which first drives the factory outwards and in the end off the planet.
- **Stages and technologies are counted over the whole journey.** What is open stays open.
- **Not offered:** Barge Pad, Heater, Deeper Holds, Banked Embers, stages 13 to 15 and all recipes of Still Iron and Awakened Iron. A journey does not reach Rime yet.

**Linked games** are those begun before there were journeys. They keep their rules: ore without end, all 15 stages at the Engine on Cinder, and [Rime](#rime) linked to it by barge. They have no Demon Gate. What holds for one kind of game only is marked as such below.

## Resources

| ID | Name | Source |
|---|---|---|
| `iron_ore` | Iron Ore | Extractor |
| `copper_ore` | Copper Ore | Extractor |
| `coal` | Coal | Extractor; fuel and steel |
| `stone` | Stone | Extractor; construction |
| `iron_plate` | Iron Plate | Furnace |
| `copper_plate` | Copper Plate | Furnace |
| `cog` | Cog | Assembler |
| `relay` | Relay | Assembler |
| `steel` | Steel | Arc Furnace |
| `crystal` | Crystal | Deep Extractor |
| `resonator` | Resonator | Assembler |
| `soul_essence` | Soul Essence | Deep Extractor on a mass grave |
| `refined_essence` | Refined Essence | Soul Forge; infernal fuel, and what Demon Engines eat |
| `soulsteel` | Soulsteel | Soul Forge |
| `fettered_core` | Fettered Core | Soul Forge; what binds a Demon Engine |
| `still_iron` | Still Iron | Deep Extractor on the body of the dead Engine, on Rime only |
| `awakened_iron` | Awakened Iron | Soul Forge |
| `field_record` | Field Record | Assembler; research |
| `deep_record` | Deep Record | Assembler; research |
| `bound_record` | Bound Record | Assembler; research |

**Souls are those of the buried dead:** the former workers of the foundry, in mass graves around it. **Infernal Energy is power, not an item:** it is generated from Refined Essence and carried by a network of its own.

Each definition has an ID, name, description, icon reference and category. The ground is ash, rock or lava, and on Rime snow, ice or chasms. Nothing can be built on lava or over a chasm; the others differ only in looks. In a linked game, deposits never run out, so a working factory is never stopped by the map.

In a journey, they do. All tiles of one resource that touch by a side are a **field**, mass graves included. It holds 100 items for each tile, and all machines on it share them. That is an ordinary planet; the other [kinds](#the-star-system) hold more or less. An empty field goes on giving a tenth of the speed, or a fifth with Last Scrapings, without end: slow is always possible, stuck never. Faster machines empty a field sooner, but do not get more out of it. Demolishing brings nothing back. The values are in `src/data/journey.ts`.

## Recipes

20 ticks = 1 second.

| Output | Inputs | Machine | Ticks | Output per minute |
|---|---|---|---|---|
| 1 ore, coal or stone | none | Extractor | 40 | 30 |
| 1 iron plate | 1 iron ore | Furnace | 40 | 30 |
| 1 copper plate | 1 copper ore | Furnace | 40 | 30 |
| 1 cog | 2 iron plate | Assembler | 40 | 30 |
| 1 relay | 1 iron plate, 2 copper plate | Assembler | 40 | 30 |
| 1 steel | 3 iron plate, 1 coal | Arc Furnace | 80 | 15 |
| 1 crystal | none | Deep Extractor | 60 | 20 |
| 1 resonator | 2 crystal, 1 steel | Assembler | 80 | 15 |
| 3 cog | 1 steel | Assembler | 80 | 45 |
| 1 field record | 1 cog, 1 copper plate | Assembler | 100 | 12 |
| 2 deep record | 1 resonator, 1 relay | Assembler | 200 | 12 |
| 2 bound record | 1 soulsteel, 1 resonator | Assembler | 200 | 12 |
| 1 soul essence | none | Deep Extractor | 60 | 20 |
| 1 refined essence | 2 soul essence | Soul Forge, 300 kW | 80 | 15 |
| 1 soulsteel | 1 refined essence, 2 steel | Soul Forge, 900 kW infernal | 80 | 15 |
| 1 fettered core | 2 soulsteel, 1 resonator, 1 refined essence | Soul Forge, 900 kW infernal | 120 | 10 |
| 1 still iron (linked games only) | none | Deep Extractor | 60 | 20 |
| 1 awakened iron (linked games only) | 2 still iron, 1 fettered core | Soul Forge, 900 kW infernal | 120 | 10 |
| 5 ore, coal or stone | none | Maw | 40 | 150 |
| 5 crystal, soul essence or still iron (linked games only) | none | Maw | 60 | 100 |
| 1 steel | 3 iron ore, 1 coal | Demon Forge | 20 | 60 |

One extractor supplies one furnace. One belt carries the output of ten.

A furnace picks its recipe from the first ore that arrives and may switch when empty. Assembler recipes are chosen by the player.

## Buildings

| Building | Size | Power | Cost | Milestone |
|---|---|---|---|---|
| Conveyor | 1 x 1 | none | 1 iron plate | M2 |
| Extractor | 2 x 2 | none | 10 iron plate, 5 stone | M2 |
| Furnace | 2 x 2 | none | 10 stone | M2 |
| Splitter | 1 x 1 | none | 5 iron plate | M3 |
| Junction | 1 x 1 | none | 5 iron plate | M3 |
| Storage | 2 x 2 | none | 20 iron plate | M3 |
| Generator | 2 x 2 | makes 900 kW | 20 iron plate, 10 copper plate | M3 |
| Power Pole | 1 x 1 | none | 1 iron plate, 1 copper plate | M3 |
| Assembler | 3 x 3 | 150 kW | 20 iron plate, 10 copper plate | M3 |
| Arc Furnace | 3 x 3 | 300 kW | 20 stone, 10 cog, 10 relay | M3 |
| Research Lab | 3 x 3 | 150 kW | 20 iron plate, 10 cog, 10 relay | research |
| Deep Extractor | 3 x 3 | 300 kW | 20 steel, 20 cog, 10 relay | M6 |
| Soul Forge | 3 x 3 | by recipe | 30 steel, 20 resonator | M7 |
| Infernal Generator | 3 x 3 | makes 3,600 kW infernal | 40 steel, 20 resonator | M7 |
| Infernal Pole | 1 x 1 | none | 1 steel | M7 |
| Maw | 5 x 5 | eats 5 refined essence per minute | 100 steel, 20 fettered core | M8 |
| Demon Forge | 6 x 6 | eats 10 refined essence per minute | 150 steel, 30 fettered core | M8 |
| Blight Beacon | 2 x 2 | 300 kW infernal, always | 20 steel, 2 fettered core | M8 |
| Barge Pad | 4 x 4 | none; its barge burns 10 refined essence per round trip | 100 steel, 50 cog, 50 relay | M9 |
| Heater | 2 x 2 | burns 5 coal per minute, always | 20 iron plate, 10 copper plate | M9 |
| Demon Gate | 6 x 6 | none | free to place; 200 steel, 100 resonator, 200 relay by conveyor | journey |
| The Core | 4 x 4 | none | pre-placed | M3 |
| The Engine | 8 x 8 | none | pre-placed | M2 |

- **Extractor:** one building for all basic deposits. All four tiles must cover the same resource, which decides what it extracts.
- **Deep Extractor:** the same for Crystal, mass graves and Still Iron, which the Extractor cannot reach. All nine tiles must cover it.
- **Soul Forge:** the player chooses the recipe, which also decides the kind of power it needs.
- **Infernal Generator:** one Refined Essence holds 14,400 kJ, so full load burns 15 per minute, the output of one Soul Forge. It runs four Soul Forges that make Soulsteel.
- **Infernal Pole:** like the Power Pole, with the same range, but for infernal power only. The two kinds never link, and may serve the same building.
- **Maw:** the Extractor's work on any deposit, five times as fast. All 25 tiles must cover the same resource.
- **Demon Forge:** makes steel from ore, without furnaces in between.
- **Blight Beacon:** [corrupts](#demon-engines-and-corruption) the ground up to 12 tiles from its middle while it has any infernal power, so that a distant ore field gains from it too.
- **Barge Pad and Heater:** in a linked game only, see [Rime](#rime). A Heater can only be built there.
- **Demon Gate:** in a journey only, see [The Demon Gate](#the-demon-gate).
- **Research Lab:** uses up records for the chosen technology, see [Progression and research](#progression-and-research).
- **Storage:** holds 200 items of any type, first in, first out. It is a buffer and does not supply construction.
- **Generator:** one coal holds 3,600 kJ, so full load burns 15 coal per minute. One coal extractor supports two generators.
- **Power Pole:** connects to poles up to 7 tiles away along each axis and serves buildings touching the 5 x 5 area around it. All poles that could serve the same building are therefore connected, so a building never belongs to two networks.
- **Conveyor, splitter and junction** can replace each other in place. The Core pays the difference.

## The star system

A new game begins on a map of a star and its six planets. It follows from the system number, 1 to 999,999, which is random unless the player types one in. The same number always gives the same system, with the same names, maps and order.

Each of the six kinds is there once. So every system offers every choice, on different ground.

| Kind | Better | Worse |
|---|---|---|
| Ordinary | | |
| Rich | Iron, copper, coal and stone: 150 for each tile, and six patches of old corruption | The Engine corrupts only 2 tiles more with each stage after the first, so 20 after six |
| Crystal | Eight crystal fields instead of four | Iron, copper, coal and stone: 60 for each tile |
| Burial | Eight mass graves instead of four | Iron, copper, coal and stone: 60 for each tile |
| Quiet | Iron, copper, coal and stone: 200 for each tile | The Engine corrupts only 1 tile more with each stage after the first, so 15 after six |
| Scarred | Eight crystal fields and eight mass graves, and six patches of old corruption | Iron, copper, coal and stone: 80 for each tile |

- **Everything is told before landing:** the kind, what is better and worse than on an ordinary planet, the ground and the ore. The first click selects a planet, and "Approach" leads to the screen on which the player [chooses where to land](#a-belt-around-the-planet). "Back" returns to the same system.
- **Old corruption** is there from the start, in patches of 10 to 14 tiles from their middle, none near the Engine. It never recedes. In all else it is like any other corruption, so machines work faster on it.
- **After a departure** the map opens again. The planet that is gone lies there as rubble. Time stands still until the player lands, and closing the page changes nothing.
- **During a game** the map can be looked at from the top bar, to pack for the planet that is wanted.
- A journey from before there were systems has one made around its planet, which counts as an ordinary one.

The values are in `src/data/kinds.ts`.

## Planets

In a linked game, a Rime goes with the first planet. New games and departures lead to planets with [a belt](#a-belt-around-the-planet). Games begun before there were belts stay on their round or square map until they leave it. There, all numbers of crystal fields and mass graves are half of those above.

- **Round,** 248 tiles across, in empty space. Nothing can be built beyond the edge. A strip of rock runs along it.
- **Ground** is one of four kinds: open plains, seas of lava, rocky highlands with hardly any lava, or many pools of lava. On Rime, chasms take the place of lava. Lava is the only ground that hinders, so the kind decides how far conveyors must go around.
- **Ore** is one of three kinds: ordinary fields, few but large ones, or many small ones, each with room for just one Maw. The four basic ores take turns, so every planet has several fields of each.
- **The start** differs too. Iron lies 17 to 20 tiles from the centre and the other three 18 to 27, one on each side. The Core stands on the side of the iron.
- **Look:** about half of all planets are green, with moss for ash and water for lava. The number of the planet decides. It is only a look: water follows every rule of lava, and ground and ore are the same. A planet keeps its look, so games from before there were green planets stay as they were. Rime always looks the same.
- **Always playable:** where lava would cut off something the Engine asks for, there is less of it.

**Dark ground.** At the start, 34 tiles around the centre are in sight: the Engine, the Core and the first four ores, on every planet. Elsewhere rock and lava can be made out, but no ore. Every building uncovers the ground around it for good: conveyors, splitters, junctions and poles 8 tiles beyond their own, all others 14. Nothing can be built where nobody has seen the ground. Rime has its own dark, around the landing. When something is needed that was not found yet, the guide gives a direction and never a distance. There are no scouts. These distances are first values, to be judged by playing.

Games begun before there were round planets stay on their square map of 256 x 256 tiles, which was the same for everyone.

### A belt around the planet

Every new game and every departure leads to one. The [design](superpowers/specs/2026-12-30-planet-as-a-ball-design.md) says what it is for.

- **384 tiles around and 124 from north to south.** The last column lies beside the first. The outermost 3 rows are always lava, and lava is more likely in the outermost 9.
- **Ground and ore** come in the same kinds as on round planets, with slightly other numbers for lava and rock (`src/world/character.ts`).
- **More crystal and graves,** as the ring is longer than a disc is wide: four fields of each, and eight where the [kind](#the-star-system) has twice as many. There is one in each equal part of the ring, and their middles are at least 16 tiles apart. Patches of old corruption are at least 32 tiles apart.
- **The player chooses where the Engine lands.** The planet does not depend on it, except for ore: the first four are laid around the landing as on a round planet, only where there is no lava, and no other basic field has its middle within 48 tiles.

**A place is allowed** if all of this holds:

| Told if not | Rule |
|---|---|
| Too near a pole | The middle of the Engine lies in rows 27 to 96 |
| Lava | No lava lies under the Engine |
| Old corruption | Its middle is at least 26 tiles away |
| Cut off | At least two crystal fields and two mass graves can be reached over land, each with at least half of its tiles left after the landing |
| No room | There is ground for the Core, and for a first ore on each side with at least 90% of its tiles on land that can be reached |

**Crystal and mass graves never refuse a place by lying under it,** as that would give them away. What lies under the Engine, the Core or a first ore is lost. A field with less than half left does not count, neither for this rule nor for what is told.

At least 15% of all places on a planet are allowed, 10% on a Scarred one. Where there are fewer, the planet is made again with other places for ore and corruption, and with less lava after every second try.

**What is told about a place.** Never where anything lies, only this:

| About | Words |
|---|---|
| The nearest crystal and the nearest mass grave that can be reached, to the middle of the field | In sight up to 34 tiles, near up to 50, far up to 80, then very far |
| Room: how much of the ground within 32 tiles is land. Beyond the edge of the belt there is none | Open from 95%, some lava from 80%, else tight |
| Old corruption | Near up to 48 tiles from its middle, else none |

**The place chosen for the player** has old corruption near if the planet has any, loses no crystal and no mass grave that can be reached, is not tight, and nothing is very far. Of those it has the shortest ways to crystal and a mass grave together. If there is none, it first gives up old corruption, then accepts to lose ore, then to be tight.

**Choosing the place.** The planet is seen from its orbit, with its ground, lava and old corruption, but no ore. A drag turns it, and the wheel comes closer. Nothing of a new game is saved before the Engine has landed.

- A marker follows the pointer: the outline of the Engine, 8 x 8 tiles, on the curved ground. It is pale where the Engine can land, and dark with a cross where it cannot.
- **While pointing, the player learns only whether the Engine can land there,** and if not, which of the five rules above speaks against it. What the place is like is told only after it was marked with a click, as it would otherwise give hidden fields away one tile after the other.
- "Cut off" is told as a place where a factory could not last, and "no room" as too little firm ground. That is true whichever part of the rule was broken, and says nothing about ore, nor that any is missing.
- A click on a refused place says why and leaves the mark where it was. A drag, a click in the sky or on a cap, and a press that stops a spin mark nothing.
- "Choose for me" marks a good place and turns the planet there. Only "Land here" lands. It needs a mark, and the place is judged once more. While the Engine lands, nothing else can be chosen. If the landing fails, the screen says so and the mark stays.
- A marker moved by the keys stays in the middle of the view: the wheel then zooms around it. It goes back to the pointer as soon as the mouse moves over the planet or presses on it.

The values are in `src/data/landing.ts`.

## Demon Engines and corruption

The Maw and the Demon Forge are **Demon Engines**. They do the work of many machines, corrupt the ground for others, and the player pays in other ways.

- **They need no power but eat Refined Essence,** through any of their inputs. They eat only for work they do, so one that waits costs nothing.
- **They cannot be switched off, only starved** or demolished.
- **Corruption spreads around one that works,** one tile in 15 seconds, up to 16 tiles from its middle. It stays while the Demon Engine only waits. It recedes, one tile in 30 seconds, when the Demon Engine starves or is gone. It lies on the ground, so demolishing and building anew cleans nothing.
- **Ordinary machines and Research Labs work 50% faster** (75% with Seasoned Iron) once all of their own ground is corrupted, for the same power. Ordinary machines are all that extract or produce and are not Demon Engines. Conveyors, generators and all other buildings are not affected.
- **Demon Engines work 25% faster** once all of their own ground is corrupted, about a minute after they start: 187.5, 125 and 75 items per minute. They then also eat 25% more per minute.
- **In a journey the Engine corrupts its planet too:** 10 tiles from its middle once it completed a stage there, and 3 more with every further one, so 25 after six. On some [kinds](#the-star-system) it is less. It spreads at the same speed and never recedes. Broken Seals does not change it. It counts the stages of this planet only, so the next planet begins clean. In a game with linked planets the Engine corrupts nothing.
- **A Blight Beacon corrupts the ground too,** up to 12 tiles from its middle, at the same speed. Without power its corruption recedes like that of a Demon Engine that starves.
- Corruption never destroys, stops or steals anything.

So corruption is good, and the player wants the factory inside it: close to the Engine, around Demon Engines, and where a Blight Beacon stands. The price is that ore there runs out sooner.

## The Demon Gate

In a journey, stage 6 opens it on every planet but the last. It takes 6 x 6 tiles, and there can be only one on each planet. It stands only where **all of its ground is corrupted,** so the player has to feed the Engine or a Demon Engine first. After six stages the Engine corrupts enough ground for it on every planet.

- **It is built up by conveyor,** from any side, like a stage of the Engine: 200 steel, 100 resonator and 200 relay. Placing it costs nothing. Until it has all of them it refuses everything else.
- **Then it takes cargo:** up to 1,000 items of any kind, or 1,500 with Wider Gate, from any side. When it is full, the conveyors wait.
- Demolishing it returns its parts and its cargo to the Core.
- **Then the Engine can be overloaded.** That takes a starter kit from the Core into the Gate: 500 iron plate, 200 copper plate, 200 steel, 100 cog, 50 relay and 50 stone. 60 seconds later the planet is gone. The factory works until then, but the Gate can no longer be demolished. The kit, the cargo and all knowledge arrive on the planet that the player chooses next. Everything else is lost.
- **The Engine's inspector offers it** once the Gate is built up. While the Core holds less than the kit, it says what is missing. It asks first and says how many items come along. Then the bar at the top counts down in game time.
- **The game saves itself first,** in a place of its own called "Before the departure", so the choice can be undone by loading. Each game has one such save, the last. If it fails, the Engine is not overloaded yet: the game says that this departure cannot be undone and asks once more. The next confirmation tries to save again and goes ahead either way. Where nothing can be stored at all, there is no such save and no second question. Loading a save of another planet does not cost the one that is left: its last save is kept, as "After the departure", or as "Played again" for the first planet.
- **At the end** the view draws back until the whole planet is seen, and it cracks, breaks and goes dark: 9 seconds, or 4 with calmer effects, without flash or shaking. Nothing can be done meanwhile. Then the star map opens. After the landing, a report says once what the last one gave: items taken from the ground, items delivered, time, and what was brought along.

The build bar shows only what the rules of the game offer on this planet: no Gate in a game with linked planets or on the last planet of a journey, no Barge Pad and Heater in a journey. Their keys do nothing there. The values are in `src/data/journey.ts`.

## Rime

The second planet of a linked game, beside **Cinder**, where the game begins. It is frozen. A second Engine lies dead in its ice: someone fed it once, and the game never says who. Both planets always produce at the same time, and one key switches the view.

**The landing.** Stage 12 opens it. It is started from the inspector of a Barge Pad on Cinder and takes 10 Refined Essence from the pad, and 500 iron plate, 200 copper plate, 200 steel, 100 cog and 50 relay from the Core. It is refused unless 100 iron plate and 50 stone would remain, so it can never leave a player without the means to go on. All it takes is in the new Core on Rime, which pays for everything built there. A Barge Pad stands beside it, free of charge. That pad cannot be demolished, so home can always send more, and there is no dead end on Rime either.

**What is there.** Iron, copper and stone near the Core, but no coal. **Still Iron** surrounds the dead Engine, which lies 44 to 54 tiles from the centre and can always be reached over land.

**The cold** stops ordinary machines and Research Labs completely; they then draw no power. A **Heater** warms its own ground and 7 tiles to every side, 16 x 16 in all. A machine works only if all of its tiles lie in the square of one burning Heater. A Heater burns whether it is needed or not. Conveyors, generators, poles, Barge Pads and Demon Engines do not feel the cold. So the player chooses: heat with coal from home, or feed Demon Engines with Refined Essence from home.

**Barges** link one pad on Cinder with one on Rime. A pad links itself to the oldest one on the other planet that is still free. More routes carry more.

- A barge takes up to 200 items each way, in the order they arrived, and needs 1 minute each way.
- It leaves Cinder as soon as it has fuel, is unloaded, and there is anything to carry at either end. It turns round on Rime as soon as it is unloaded there.
- **Fuel** is 10 Refined Essence for each round trip, loaded on Cinder. The port with the flame takes fuel and nothing else, up to 20; the other takes cargo, also Refined Essence. On Rime both ports take cargo.
- A pad holds a full load that waits and a full load that has arrived. If nothing takes away what arrived, the barge waits.
- Demolishing a pad loses nothing: what it holds goes to the Core of its planet. A barge that finds no pad flies back with its cargo.

Buildings, power, corruption and the Core belong to one planet each. Stages, technologies, research and the statistics are shared. The Engine that must be fed is the one on Cinder.

## Construction and the Core

Everything is built from **the Core**, the foundry's surviving heart. It stands beside the Engine, on the side of the ore that the first stage needs.

- Building spends items from the Core. Belts can deliver any item to it. It has no output and no capacity limit.
- Demolishing refunds the full cost to the Core, plus any contents.
- The game starts with 100 iron plates and 50 stone in the Core.
- The starting area always has iron, copper, coal and stone within 30 tiles of the map's centre, and no lava. On a belt, the place where the Engine landed counts as the centre, and the way around lava can be longer. The innermost 12 tiles have no deposits, leaving room for the Core and the Engine.

**There must be no dead end.** Test this, and keep it when changing costs.

- **Building never ruins anyone.** While a planet is played, Core stock plus the value of standing buildings never falls. There are two exceptions. The landing on Rime moves some of it there and is refused unless the starting stock remains. The overload moves the starter kit from the Core into the Gate, for the next planet.
- **The starting stock is enough to begin:** an extractor, a furnace and up to 90 belts, so an iron line back to the Core. At about 10 of 160,000 allowed landing places on a belt it is not, as the way around lava is longer there, up to 261 tiles. They stay allowed. Basic extraction and smelting need no power, so a blackout cannot lock the player out either.
- **In a journey, an empty field still gives a tenth.** So everything a planet asks for can still be made there, only slowly.
- **Leaving a planet writes off its factory,** and is refused without the starter kit, which holds more than the starting stock.

## The Engine

The Engine stands in the centre of the map, or on a belt where it landed, and is fed by belts from any side. It cannot be demolished. The game opens on a view of the Engine, the Core and the ore the first stage needs. On a belt neither the bars nor a single notice covers the Engine, and the ore is in view only if it is near enough. After a departure the report may lie over the Engine until it is closed. It accepts items the current stage still needs and refuses others, which creates backpressure. After its last stage it accepts any item that its stages asked for and keeps a lifetime total, so the factory never stalls.

| Stage | Demand | Opens when complete |
|---|---|---|
| (start) | | Conveyor, Extractor, Furnace |
| 1. Ignition | 100 iron plate | Splitter, Junction |
| 2. First Hunger | 300 iron plate, 200 copper plate | Generator, Power Pole, Assembler |
| 3. The Mechanism | 150 cog, 150 relay | Arc Furnace, Research Lab, the field record recipe |
| 4. Iron Will | 300 steel | Deep Extractor, the resonator and deep record recipes |
| 5. The Deep | 200 crystal, 100 steel | |
| 6. Resonance | 150 resonator, 150 relay | Deep Extractors may open mass graves; in a journey, the Demon Gate |
| 7. Exhumation | 200 soul essence, 100 resonator | Soul Forge |
| 8. Refinement | 200 refined essence, 150 steel | Infernal Generator, Infernal Pole, the soulsteel and bound record recipes |
| 9. Soulsteel | 150 soulsteel, 150 resonator | The fettered core recipe |
| 10. The Binding | 100 fettered core, 300 steel | Maw, Blight Beacon |
| 11. Appetite | 1,500 iron plate, 100 fettered core | Demon Forge |
| 12. Dominion | 1,000 steel, 150 fettered core | In a linked game, Barge Pad, Heater and the landing on Rime |
| 13. Landfall | 300 still iron, 500 steel | The awakened iron recipe |
| 14. The Waking | 150 awakened iron | |
| 15. The Second Mouth | 300 awakened iron, 150 fettered core | |

Stages 13 to 15 are for linked games only. In a journey, the Engine of each planet is fed its share, see [The journey](#the-journey).

Each stage must visibly and audibly change the Engine.

There is no penalty for feeding slowly.

## Progression and research

Two things open what is new: feeding the Engine, and research in a Research Lab.

- **A completed stage opens what the next one needs,** free of charge. A test proves that every stage can be reached without any technology.
- **Research gives extras.** It is a chain of its own, and it competes with the Engine for the same ore. What to find out, and when, is the player's choice.

**Records** are ordinary items, made in Assemblers: [recipes](#recipes). Stage 3 opens the Field Record together with the Lab, stage 4 the Deep Record, stage 8 the Bound Record. They can travel in the Gate.

**The Research Lab** works on one technology at a time, the same for every Lab on every planet.

- In 100 ticks it uses up one **set**: one of each record that the technology asks for. So one Assembler supplies one Lab for each kind of record, and more Labs are faster.
- It takes only the records that the chosen technology asks for, up to two sets besides the one it works on. Without a choice it takes nothing, and says so.
- It needs power, works faster on corrupted ground and stops in the cold like an ordinary machine.
- Changing the choice loses nothing. What was found out about each technology is kept, also through a departure.

**The tech tree** opens from the top bar. A technology can be chosen once the one before it is known.

| Branch | Technology | After | Sets | Records | Effect |
|---|---|---|---|---|---|
| Mining | Sharper Drills | | 60 | Field | Extractors and Deep Extractors work 50% faster |
| | Deeper Seams (journey only) | Sharper Drills | 80 | Field, Deep | Ore fields hold 25% more, also those in use or exhausted |
| | Last Scrapings (journey only) | Deeper Seams | 80 | Field, Deep | Exhausted fields give a fifth of the speed instead of a tenth |
| Foundry | Hotter Fires | | 60 | Field | Furnaces work 50% faster |
| | Cast Cogs | Hotter Fires | 60 | Field | Opens the recipe 1 steel to 3 cogs |
| | Tighter Gears | Cast Cogs | 80 | Field, Deep | Assemblers and Arc Furnaces work 50% faster, for the same power |
| Power | Slow Burning | | 60 | Field | Coal gives Generators 50% more energy |
| | Long Vigil | Slow Burning | 80 | Deep, Bound | Refined Essence gives Infernal Generators 50% more energy |
| | Banked Embers (linked only) | Slow Burning | 60 | Deep, Bound | Heaters burn 50% longer for each coal |
| Logistics | Storage | | 30 | Field | Opens the Storage |
| | Wider Gate (journey only) | Storage | 80 | Field, Deep | The Demon Gate takes 1,500 items of cargo instead of 1,000 |
| | Deeper Holds (linked only) | Storage | 80 | Deep, Bound | Barges carry 300 items each way instead of 200, and pads hold as much |
| Souls | Swifter Rites | | 60 | Deep, Bound | Soul Forges work 50% faster, for the same power |
| | Rationing | Swifter Rites | 80 | Deep, Bound | Demon Engines work 50% longer for each Refined Essence |
| Corruption | Seasoned Iron | | 80 | Field, Deep | Ordinary machines and Research Labs on corrupted ground work 75% faster instead of 50% |
| | Broken Seals | Seasoned Iron | 80 | Deep, Bound | Corruption spreads 20 tiles instead of 16 around Demon Engines, and 15 instead of 12 around Blight Beacons |

**Games from before there were Labs** keep what they bought. Each Insight that was not spent, the currency of that time, is worth 40 sets that need no records. The next choices use them up first.

A craft takes whole ticks, so 50% faster means 27 ticks instead of 40, 40 instead of 60 and 54 instead of 80.

**Crystal** lies in two deposits, 40 to 60 tiles from the centre, on opposite sides of the map. Both can always be reached over land. On [a belt](#a-belt-around-the-planet) there are more, and how far they are depends on the landing. The distance is the challenge: a long conveyor and a long power line.

**Mass graves** lie in two places, 60 to 90 tiles from the centre, on opposite sides of the map, and can be reached over land like Crystal. On a belt it is as with Crystal.

**Infernal power** is the challenge of these stages: a second network, beside the first, fed by the product of the first.

**Guided start.** One line above the build bar names the next useful step, and the planet if it is not the one in view. It follows from what is built and delivered, never from a script, so a player who does things in another order is not held up. When an item waits before a building that never takes it, and what that building needs waits behind it, the line names the item and the place. In a journey it also says when a field in use runs low or is exhausted, and which way more lies if none is in sight, and leads through the Gate and the departure. It suggests a Research Lab once, in the stage after the one that opens it and only when nothing else is to be done, and never says what to research. It can be switched off, and nothing else waits for it. On the first planet it says once, for half a minute, that corrupted ground makes machines faster.

**The manual** explains the loop, the stages of the Engine and every tool, with what each costs, needs and makes. It opens from the menu and, during a game, from the bar at the top. It shows everything from the start, with what opens it, as the build bar does. The game goes on behind it. It tells only of what the rules of the game offer: barges and Rime in a linked game, fields, choosing a place to land, the Gate and leaving a planet in a journey. How to move and what rests from afar depends on whether the planet has a belt. Where a place to land is refused although the ground looks good, it says no more than the landing screen does, so that it gives no hidden ore away. The menu shows the one for a journey on a belt.

**Settings:** volume, interface size, camera speed, calmer effects and the guide. They belong to the browser, not to a save.

## Interface

It should look like a professional desktop strategy game: dense, compact and quiet. The factory fills the viewport.

- **Top:** the planet in view (after the landing) or the planet of a journey with the sign of its kind, the star map, the tech tree with how far the chosen technology is, the countdown while there is one, its stock and power, rates over both planets, speed controls
- **Bottom:** build bar with categories and hotkeys
- **Side, only when something is selected:** inspector with contents, recipe, power and the reason it is stopped. It ends above the build bar and scrolls if it is longer
- **Engine progress:** a compact line that expands on click

**Drawing conveyors.** A drag draws a line with at most one corner, along the longer side first; R flips the bend. Starting on a conveyor turns it, which continues a line around a corner. Ending on one joins it without turning it. Crossing one at a right angle builds a junction there; a line passes straight through a junction that exists. A line may also start behind or end before a splitter or junction. Any other overlap is refused. A line is built completely or not at all.

**A planet with a belt** is played as a ball, close by and from afar.

- The view goes around it without an end. In the north and south it stops at the edges of the belt. North is always up.
- The wheel zooms without steps, from 2x to the whole planet. Page Up tilts the view up to 35 degrees towards the horizon, Page Down back, unless a panel that scrolls has the focus: then they scroll it. From far away the tilt gives way.
- **Buildings stand up from the ground,** but not from afar. With a tool in hand they sink flat, so that nothing is hidden while building. Without one, a click takes the building that is seen there, also at its tower. A setting keeps them flat.
- **From afar tools rest:** once tiles are smaller than 8 pixels, or the whole planet is in view. Nothing can be built, demolished or inspected there. A drag spins the planet, which runs on until it rests or is pressed; with calmer effects it stops at once. A click leads to that place, at 1x, but a press that stops a spin is no click. In the sky and on the caps it does nothing. The hint line says so.
- **Home leads back to the Engine,** as close as the view is, or at 1x from afar. Where nothing in view was ever uncovered, the screen is nearly black, and the hint line names that key instead of anything else.
- A drag ends as what it began as. A conveyor that was begun close by can be drawn while zooming out, and a spin never builds. A conveyor that is let go over the sky is not built.

Avoid oversized cards, mobile-style buttons, large rounded panels, permanent quest panels and unnecessary popups.

| Input | Action |
|---|---|
| WASD / arrows, middle-drag | Move the camera |
| Wheel | Zoom towards the pointer. Past the furthest step out, the whole planet |
| Page Up / Page Down | Tilt the view and back, on a planet with a belt |
| Home | Back to the Engine, on a planet with a belt |
| 1 to 9, 0, E, F, G, T, V, B, N, C, H, K, L | Choose a building |
| M | Look at the other planet, in a linked game |
| R / Shift+R | Rotate, or flip the bend while drawing |
| Left click / drag | Place or select / draw a belt line. From afar, on a planet with a belt: go there / spin it |
| Right click, Esc | Step back: stop the drag, put the tool away, clear the selection |
| X | Demolish mode |
| Q | Pick the building under the pointer |
| Space | Pause |
| Choosing where to land: left drag, wheel, left click | Turn the planet, zoom, mark the place |
| Choosing where to land: Page Up / Page Down | Tilt the view and back |
| Choosing where to land: arrows, Shift + arrows | Move the marker by one tile, or by 8. The planet turns along |
| Choosing where to land: Enter, Esc | Mark the place, and land on it if it is marked already. Go back |
| F1 | Open or close the manual. Esc closes it too, and the arrows, Page Up and Page Down scroll it |
