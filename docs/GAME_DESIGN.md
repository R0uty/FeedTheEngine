# Game design

All numbers are **starting values for playtesting**, chosen for simple ratios. Change them here and in `src/data` together.

## Pillars

1. **Automation first.** Most play time goes into designing and improving production.
2. **Scale.** A few machines grow into an enormous complex.
3. **Everything feeds the Engine.** Each resource leads to it, directly or through something it demands.
4. **Freedom.** Goals say what to deliver, never how to build it.
5. **Oppressive atmosphere.** The world provides it; the interface stays clear.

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

**Souls are those of the buried dead:** the former workers of the manufactorum, in mass graves around it. **Infernal Energy is power, not an item:** it is generated from Refined Essence and carried by a network of its own.

Each definition has an ID, name, description, icon reference and category. The ground is ash, rock or lava. Nothing can be built on lava; ash and rock differ only in looks. Deposits never run out, so a working factory is never stopped by the map.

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
| 1 soul essence | none | Deep Extractor | 60 | 20 |
| 1 refined essence | 2 soul essence | Soul Forge, 300 kW | 80 | 15 |
| 1 soulsteel | 1 refined essence, 2 steel | Soul Forge, 900 kW infernal | 80 | 15 |
| 1 fettered core | 2 soulsteel, 1 resonator, 1 refined essence | Soul Forge, 900 kW infernal | 120 | 10 |
| 5 ore, coal or stone | none | Maw | 40 | 150 |
| 5 crystal or soul essence | none | Maw | 60 | 100 |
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
| Deep Extractor | 3 x 3 | 300 kW | 20 steel, 20 cog, 10 relay | M6 |
| Soul Forge | 3 x 3 | by recipe | 30 steel, 20 resonator | M7 |
| Infernal Generator | 3 x 3 | makes 3,600 kW infernal | 40 steel, 20 resonator | M7 |
| Infernal Pole | 1 x 1 | none | 1 steel | M7 |
| Maw | 5 x 5 | eats 5 refined essence per minute | 100 steel, 20 fettered core | M8 |
| Demon Forge | 6 x 6 | eats 10 refined essence per minute | 150 steel, 30 fettered core | M8 |
| Ward | 2 x 2 | 300 kW infernal, always | 20 steel, 2 fettered core | M8 |
| The Core | 4 x 4 | none | pre-placed | M3 |
| The Engine | 8 x 8 | none | pre-placed | M2 |

- **Extractor:** one building for all basic deposits. All four tiles must cover the same resource, which decides what it extracts.
- **Deep Extractor:** the same for Crystal and mass graves, which the Extractor cannot reach. All nine tiles must cover it.
- **Soul Forge:** the player chooses the recipe, which also decides the kind of power it needs.
- **Infernal Generator:** one Refined Essence holds 14,400 kJ, so full load burns 15 per minute, the output of one Soul Forge. It runs four Soul Forges that make Soulsteel.
- **Infernal Pole:** like the Power Pole, with the same range, but for infernal power only. The two kinds never link, and may serve the same building.
- **Maw:** the Extractor's work on any deposit, five times as fast. All 25 tiles must cover the same resource.
- **Demon Forge:** makes steel from ore, without furnaces in between.
- **Ward:** keeps corruption away from the ground up to 5 tiles beyond its own on every side, 12 x 12 in all, while it has any infernal power.
- **Storage:** holds 200 items of any type, first in, first out. It is a buffer and does not supply construction.
- **Generator:** one coal holds 3,600 kJ, so full load burns 15 coal per minute. One coal extractor supports two generators.
- **Power Pole:** connects to poles up to 7 tiles away along each axis and serves buildings touching the 5 x 5 area around it. All poles that could serve the same building are therefore connected, so a building never belongs to two networks.
- **Conveyor, splitter and junction** can replace each other in place. The Core pays the difference.

## Demon Engines and corruption

The Maw and the Demon Forge are **Demon Engines**. They do the work of many machines, and the player pays in other ways.

- **They need no power but eat Refined Essence,** through any of their inputs. They eat only for work they do, so one that waits costs nothing.
- **They cannot be switched off, only starved** or demolished.
- **Corruption spreads around one that works,** one tile in 15 seconds, up to 16 tiles from its middle. It stays while the Demon Engine only waits. It recedes, one tile in 30 seconds, when the Demon Engine starves or is gone. It lies on the ground, so demolishing and building anew cleans nothing.
- **Ordinary machines work at half speed** if any of their tiles is corrupted, and draw full power. Conveyors, generators and all other buildings are not affected.
- **Demon Engines work 25% faster** once all of their own ground is corrupted, about a minute after they start: 187.5, 125 and 75 items per minute. They then also eat 25% more per minute.
- Corruption never destroys, stops or steals anything.

So the player chooses: build Demon Engines far away and lead long conveyors to them, or close by and hold the ground with Wards.

## Construction and the Core

Everything is built from **the Core**, the manufactorum's surviving heart. It stands beside the Engine, on the side of the ore that the first stage needs.

- Building spends items from the Core. Belts can deliver any item to it. It has no output and no capacity limit.
- Demolishing refunds the full cost to the Core, plus any contents.
- The game starts with 100 iron plates and 50 stone in the Core.
- The starting area always has iron, copper, coal and stone within 30 tiles of the map's centre, and no lava. The innermost 12 tiles have no deposits, leaving room for the Core and the Engine.

**This makes a dead end impossible.** Core stock plus the value of standing buildings never falls, and the starting stock pays for an iron line back to the Core: an extractor, a furnace and up to 90 belts. Basic extraction and smelting need no power, so a blackout cannot lock the player out either. Test the invariant, and keep it when changing costs.

## The Engine

The Engine stands in the centre of the map and is fed by belts from any side. It cannot be demolished. The game opens on a view of the Engine, the Core and the ore the first stage needs. It accepts items the current stage still needs and refuses others, which creates backpressure. After the last available stage it accepts any item from earlier stages and keeps a lifetime total, so the factory never stalls.

| Stage | Demand | Opens when complete | Insight |
|---|---|---|---|
| (start) | | Conveyor, Extractor, Furnace | |
| 1. Ignition | 100 iron plate | Splitter, Junction | 1 |
| 2. First Hunger | 300 iron plate, 200 copper plate | Generator, Power Pole, Assembler | 1 |
| 3. The Mechanism | 150 cog, 150 relay | Arc Furnace | 2 |
| 4. Iron Will | 300 steel | Deep Extractor, the resonator recipe | 2 |
| 5. The Deep | 200 crystal, 100 steel | | 2 |
| 6. Resonance | 150 resonator, 150 relay | Deep Extractors may open mass graves | 2 |
| 7. Exhumation | 200 soul essence, 100 resonator | Soul Forge | 1 |
| 8. Refinement | 200 refined essence, 150 steel | Infernal Generator, Infernal Pole, the soulsteel recipe | 1 |
| 9. Soulsteel | 150 soulsteel, 150 resonator | The fettered core recipe | 2 |
| 10. The Binding | 100 fettered core, 300 steel | Maw, Ward | 1 |
| 11. Appetite | 1,500 iron plate, 100 fettered core | Demon Forge | 1 |
| 12. Dominion | 1,000 steel, 150 fettered core | | 2 |

Each stage must visibly and audibly change the Engine.

There is no penalty for feeding slowly.

## Progression and research

Feeding **is** the research system. There is no separate science item or lab.

- **A completed stage opens what the next one needs,** free of charge. If that cost Insight, a player could spend it on something else and be stuck. A test proves that every stage can be reached without any technology.
- **Insight buys extras.** The stages give 18 in total, exactly what all technologies cost, so in the end nothing is missed. Until then the order is the player's choice.

| Technology | Insight | Effect |
|---|---|---|
| Storage | 1 | Opens the Storage |
| Cast Cogs | 1 | Opens the recipe 1 steel to 3 cogs |
| Sharper Drills | 2 | Extractors and Deep Extractors work 50% faster |
| Hotter Fires | 2 | Furnaces work 50% faster |
| Tighter Gears | 2 | Assemblers and Arc Furnaces work 50% faster, for the same power |
| Slow Burning | 2 | Coal gives 50% more energy |
| Swifter Rites | 2 | Soul Forges work 50% faster, for the same power |
| Long Vigil | 2 | Refined Essence gives Infernal Generators 50% more energy |
| Containment Order | 2 | Corruption spreads 12 tiles instead of 16. Where it reaches further, it recedes |
| Rationing | 2 | Demon Engines work 50% longer for each Refined Essence |

A craft takes whole ticks, so 50% faster means 27 ticks instead of 40, 40 instead of 60 and 54 instead of 80.

**Crystal** lies in two deposits, 40 to 60 tiles from the centre, on opposite sides of the map. Both can always be reached over land. The distance is the challenge: a long conveyor and a long power line.

**Mass graves** lie in two places, 60 to 90 tiles from the centre, on opposite sides of the map, and can be reached over land like Crystal.

**Infernal power** is the challenge of these stages: a second network, beside the first, fed by the product of the first.

**Guided start.** One line above the build bar names the next useful step. It follows from what is built and delivered, never from a script, so a player who does things in another order is not held up. It can be switched off, and nothing else waits for it.

**Settings:** volume, interface size, camera speed, calmer effects and the guide. They belong to the browser, not to a save.

## Later systems

Direction only. Do not build or prepare code for these early. Each needs a design section here, approved by the owner, before its milestone starts.

- **Planets (M9):** new terrain, hazards and resources, linked by logistics.

## Interface

It should look like a professional desktop strategy game: dense, compact and quiet. The factory fills the viewport.

- **Top:** stock, rates, power, speed controls
- **Bottom:** build bar with categories and hotkeys
- **Side, only when something is selected:** inspector with contents, recipe, power and the reason it is stopped
- **Engine progress:** a compact line that expands on click

**Drawing conveyors.** A drag draws a line with at most one corner, along the longer side first; R flips the bend. Starting on a conveyor turns it, which continues a line around a corner. Ending on one joins it without turning it. Crossing one at a right angle builds a junction there; a line passes straight through a junction that exists. A line may also start behind or end before a splitter or junction. Any other overlap is refused. A line is built completely or not at all.

Avoid oversized cards, mobile-style buttons, large rounded panels, permanent quest panels and unnecessary popups.

| Input | Action |
|---|---|
| WASD / arrows, middle-drag | Move the camera |
| Wheel | Zoom towards the pointer |
| 1 to 9, 0, E, F, G, T, V, B, N | Choose a building |
| R / Shift+R | Rotate, or flip the bend while drawing |
| Left click / drag | Place or select / draw a belt line |
| Right click, Esc | Step back: stop the drag, put the tool away, clear the selection |
| X | Demolish mode |
| Q | Pick the building under the pointer |
| Space | Pause |
