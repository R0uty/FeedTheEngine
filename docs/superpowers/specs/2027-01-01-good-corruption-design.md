# Corruption is good

**Status: approved by the owner on 2027-01-01.**

## Intent

The owner, 2027-01-01: corruption is good and should speed up extraction and production. Until now it halved the speed of ordinary machines.

**Decided by the owner**
- Corrupted ground makes extraction and production faster.
- The Ward, which kept corruption away, spreads it instead.

Everything below this line is proposed here.

**The loop:** feed the Engine, its corruption spreads, the factory on it works faster, the ore runs out sooner, and the player leaves for the next planet.

## Approaches

| | For | Against |
|---|---|---|
| **A flat bonus on corrupted ground (proposed)** | Easy to see and to plan for. Only values and a few rules change, and saves stay as they are | Where corruption lies counts, not how old it is |
| A bonus that grows the longer ground is corrupted | More to look forward to | Needs a second map in the state, and the player cannot see the value |
| A bonus that also costs something, such as more power | A trade-off at every machine | The owner wants corruption to be good. The ore that runs out sooner is price enough |

## Rules

1. **Ordinary machines and Research Labs work 50% faster on corrupted ground,** for the same power. Ordinary machines are all that extract or produce and are not Demon Engines.
2. **All of a building's ground has to be corrupted.** That is the rule for Demon Engines already, so there is one rule for all. Demon Engines keep their 25%.
3. **The Ward becomes the Blight Beacon.** With infernal power it corrupts up to 12 tiles from its middle, one tile in 15 seconds. Without power the corruption recedes, one tile in 30 seconds. Size, price, power (300 kW) and the stage that opens it stay.
4. **Nothing keeps corruption away any more.** It still destroys, stops and steals nothing. Conveyors, generators and the cold are not affected.
5. **These rules hold in every game,** older ones too. A Ward that stands in a save begins to spread corruption as soon as it has power.

## Technologies

| Now | Then |
|---|---|
| Seasoned Iron: 75% speed on corrupted ground instead of 50% | Seasoned Iron: 75% faster on corrupted ground instead of 50% |
| Containment Order: corruption around Demon Engines reaches 12 tiles instead of 16 | Broken Seals: it reaches 20 tiles instead of 16, and 15 instead of 12 around a Blight Beacon |

The branch "Containment" is called "Corruption". Prices stay. Whoever found out a technology keeps it.

## Planets

| Kind | Better | Worse |
|---|---|---|
| Ordinary | | |
| Rich | 150 basic ore for each tile, and six patches of old corruption | The Engine corrupts 2 tiles more with each stage after the first instead of 3: 20 after six instead of 25 |
| Crystal, Burial | As now | As now |
| Quiet | 200 basic ore for each tile instead of 80, the most of all | The Engine corrupts only 1 tile more with each stage, as now: 15 after six |
| Scarred | Twice the crystal and mass graves, as now, and six patches of old corruption | 80 basic ore for each tile, and fewer places to land |

**Landing**
- The Engine still cannot land less than 26 tiles from the middle of old corruption. That rule also decides how planets are made, so lifting it would change the ground under existing games. The edge of a patch may still lie 12 tiles from the middle of the Engine, which is where a factory begins.
- "Choose for me" prefers a place near old corruption, after near ore, whole ore and room.
- The landing screen shows "Old corruption: near" as something good.

## What the player is told

- **Inspector:** "Corrupted ground: 50% faster". If only a part of the ground is corrupted, it says that all of it has to be.
- **While placing a machine:** the hint line says so too, before it is built.
- **Guide:** it no longer asks for a Ward. Once, when the first ground around the Engine is corrupted, it says that machines work faster there.
- **Manual and star map:** every sentence that calls corruption bad is rewritten.
- The look of corruption stays. The Blight Beacon keeps the picture of the Ward, and shows its reach while it is placed.

## Not part of this

New pictures or sounds, corruption that changes what a machine makes, and any change to the demands of the Engine.

## Done when

- Tests hold each rule above, with a building half on corrupted ground, a Beacon that loses its power, both technologies, and saves of every older version.
- No item is created or lost.
- The test player that follows the guide still leaves every kind of planet. The times to each stage are measured before and after and reported. If stage 6 comes more than a third sooner, the owner is asked about the bonus before anything is merged.
- Nothing in the game, the manual or the documents calls corruption bad.

## Left to the builder

The exact wording, and how the state keeps the corruption of a Beacon. It should need no new save version, as discs are stored by their middle already.
