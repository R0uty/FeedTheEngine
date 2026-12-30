# A star system to choose from, and a tech tree with a Research Lab

**Status: approved by the owner on 2026-12-30. Slices 1 and 2 are built. Slice 1 still has stand-in pictures.** It continues slice 3 of [the journey](2026-12-29-planet-journey-design.md) and comes before its slice 2. What gets built is described in the canonical docs, which win over this text.

## Intent

The owner, 2026-12-30: a new game begins with a randomly generated star system. The player selects the planet to start on, and the next one after each destruction. A tech tree takes the place of the shop for Insight.

**Decided by the owner**
- The system is random, and the choice comes at the start and after every explosion.
- A tech tree replaces the Insight shop.
- Technologies are paid for in a Research Lab, not by feeding the Engine.
- New pictures are made by ChatGPT Astra, from prompts written here.

Everything else below is a proposal. The owner asked for this before playing the first departure to its end, so the exit criterion of that milestone stays open and does not block this.

## Goals

- Two planets differ enough that a player wants one and avoids another, for reasons shown before landing.
- What a planet lacks or has in plenty changes which technology is worth researching first.
- Research is a production chain that competes with the Engine for the same ore.

## Not goals

- No travel back, no several stars, no factories on two planets at once.
- No technology that excludes another. Ore and time limit the player, not a rule.
- No technology that a stage of the Engine needs. Those things still open by themselves.

**It has failed, even if it works,** if players pick planets by looks alone, or if the Lab is built once and forgotten.

## Approaches

**What a choice of planet decides**

| | What | For | Against |
|---|---|---|---|
| **A, chosen** | Stages follow the journey: the first planet is always fed stages 1 to 6, whichever it is. Planets differ by kind | Every choice can be finished | The kinds have to be balanced |
| B | A map over a fixed order of planets | Little work | No choice, only a picture |
| C | Every planet has stages of its own | The planets differ most | Stages build on each other, so many orders would be dead ends |

**How research is paid for**

| | What | For | Against |
|---|---|---|---|
| **A, chosen by the owner** | A Research Lab uses up records made for it | A chain of its own, known from other games of this kind | It feeds something other than the Engine |
| B | The Engine asks for items | The Engine stays the only goal | Research and stages would wait for each other at one place |
| C | Insight, drawn as a tree | The least work | Still the shop |

## Slices

1. **The star system.** Can be played without slice 2.
2. **The Research Lab and the tech tree.**
3. **Frozen planets and stages 13 to 15.** Not designed here. A frozen planet stops the very Extractor that would dig the coal for the first Heater, so it needs a way to begin. **Until then no frozen planet is on the map**, and a journey has two landings, as today: six planets to choose from, then the five that are left.

---

## Slice 1: The star system

### The system

- A **system number** from 1 to 999,999 takes the place of the planet number in the menu. The same number always gives the same system.
- One star and **six planets**, each with its own name, ground, ore layout, look and kind.
- The six kinds below each appear once, in mixed order. So every system offers every choice, but on different ground.

| Kind | Strength | Price |
|---|---|---|
| Ordinary | none | none |
| Rich | Iron, copper, coal and stone: 150 items for each tile instead of 100 | Six patches of old corruption, 10 to 14 tiles in radius, at least 40 tiles from the centre |
| Crystal | Four crystal deposits instead of two | The four basic ores: 60 items for each tile |
| Burial | Four mass graves instead of two | The four basic ores: 60 items for each tile |
| Quiet | The Engine corrupts 10 tiles, and 1 more for each further stage instead of 3 | The four basic ores: 80 items for each tile |
| Scarred | Four crystal deposits and four mass graves | Six patches of old corruption, and 80 items for each tile of the basic ores |

- **Old corruption** follows the known rules, but never recedes. Wards hold it back. The Demon Gate can stand on it.
- **When to go matters too.** Stages 1 to 6 need crystal and no souls, stages 7 to 12 need both. So a Burial planet is a poor first choice and a good second one.
- The poorest planet still has enough: the least iron measured on a whole planet was 22,800, so 13,680 at 60 for each tile. Stages 1 to 6 take 2,650, besides what is built.
- An empty field still gives a tenth on every planet, so no kind is a dead end.

### The map

A screen of its own: the star at the left, the planets on their orbits, each a globe drawn from its real map. Making a map takes about 5 ms, so all six can be shown.

```
  SYSTEM 48213                                   [ Another ]

     ☼ ──── ● ───── ● ───── ✕ ───── ● ───── ● ───── ●
          Ashfall  Tallow  Cinder  Quern   Hollin  Marrow

  ┌ TALLOW ─────────────────────────────────────────────┐
  │ Burial planet            Seas of lava, large fields │
  │ + Four mass graves instead of two                   │
  │ − Basic ore: 60 for each tile instead of 100        │
  │                                      [ Land here ]  │
  └─────────────────────────────────────────────────────┘
```

- **New game** opens it, with the system number and "Another". "Land here" begins the game.
- **After an explosion** it opens when the farewell ends. The destroyed planet is rubble and cannot be selected. The cargo and starter kit that travel along are listed. The first click selects, and "Land here" decides.
- **During a game** a button in the top bar opens it to look only, so that the player can pack for a planet. The game goes on behind it, as with the manual.
- Works with mouse and keyboard, and is readable at 1024 x 640 with the largest interface.

### Leaving

- The overload, the countdown and the farewell stay as they are. Afterwards the game **waits for the choice**: no tick runs, and the only command accepted is `land` with a planet.
- The game is saved in this state. Closing the page and coming back shows the map again.
- "Before the departure" still undoes everything.

### State and saves

- The state gets the system: its number, and for each planet its number, name, kind, look and whether it is gone. They are stored, not worked out again, so that later changes to the generator never alter a running game.
- `land` is a command like any other, so the same commands give the same game.
- Save version 10. A running journey keeps its planet and name as the kind Ordinary. The planets it can still go to are made from its number. A game already on its second planet stays there. Linked games have no system and no map.

### Done when

- On 300 systems: all six planets can be made and hold everything that stages 1 to 12 ask for, and the Gate finds a place after six stages, also on a Quiet planet.
- The test player that only follows the guide leaves each of the six kinds, and finishes stage 12 on each as the second planet.
- A scripted game with the mouse picks a planet, blows it up, picks another and lands.
- Everything is accounted for, and saving and loading holds, also while the game waits for the choice.
- Everything the map says about a planet is worked out from the data that the simulation uses.
- The manual and the guide explain the map. The benchmark meets its targets.

---

## Slice 2: The Research Lab and the tech tree

### Records

Three new items. Delivered to a Lab, they become knowledge.

| Record | Made from | Machine | Ticks | Per minute | Opens with |
|---|---|---|---|---|---|
| Field Record | 1 cog, 1 copper plate | Assembler | 100 | 12 | Stage 3, with the Lab |
| 2 Deep Records | 1 resonator, 1 relay | Assembler | 200 | 12 | Stage 4 |
| 2 Bound Records | 1 soulsteel, 1 resonator | Assembler | 200 | 12 | Stage 8 |

### The Research Lab

- 3 x 3, 150 kW, 20 iron plate, 10 cog and 10 relay. **Stage 3 opens it**, when cogs and relays are being made anyway.
- The player chooses **one technology at a time** in the tree. Every Lab works on it.
- In 100 ticks a Lab uses one of each record that the technology asks for. So one Assembler supplies one Lab, and more Labs are faster.
- A Lab takes only the records the chosen technology asks for. Without one it takes nothing, and says so.
- Changing the choice loses nothing: progress is kept for every technology, also through an explosion. Records are ordinary items, so they can travel in the Gate.

### The tree

```
MINING       Sharper Drills ─ Deeper Seams* ─ Last Scrapings*
FOUNDRY      Hotter Fires ─── Cast Cogs ───── Tighter Gears
POWER        Slow Burning ─── Long Vigil
LOGISTICS    Storage ──────── Wider Gate*
SOULS        Swifter Rites ── Rationing
CONTAINMENT  Seasoned Iron* ─ Containment Order              * new
```

A technology can be chosen once the one before it is known. F, D and B are Field, Deep and Bound Records, each that many.

| Technology | Cost | Effect |
|---|---|---|
| Sharper Drills | 60 F | As today |
| Deeper Seams | 80 F, D | Fields hold 25% more, also those already in use |
| Last Scrapings | 80 F, D | Empty fields give a fifth instead of a tenth |
| Hotter Fires | 60 F | As today |
| Cast Cogs | 60 F | As today |
| Tighter Gears | 80 F, D | As today |
| Slow Burning | 60 F | As today |
| Long Vigil | 80 D, B | As today |
| Storage | 30 F | As today |
| Wider Gate | 80 F, D | The Gate takes 1,500 items of cargo instead of 1,000 |
| Swifter Rites | 60 D, B | As today |
| Rationing | 80 D, B | As today |
| Seasoned Iron | 80 F, D | Ordinary machines on corrupted ground work at 75% instead of 50% |
| Containment Order | 80 D, B | As today |

Linked games also have Deeper Holds after Storage (80 D, B) and Banked Embers after Slow Burning (60 D, B).

**Why they answer the planets:** Seasoned Iron makes Rich and Scarred planets worth more. Deeper Seams and Last Scrapings make Crystal, Burial and Quiet planets easier. Wider Gate pays on whichever planet has too much.

### The screen

Full screen, opened from the top bar where Insight is today. Each technology is a tile with picture, name and state: known, being researched with its progress, can be chosen, or waits for another. A click shows effect, cost and the button. The game goes on behind it.

### Insight goes

- Stages no longer give Insight, and the shop is gone, in linked games too. Keeping both would mean two systems to maintain.
- **Older saves keep every technology they bought**, also where the one before it is missing. Each unspent Insight becomes a credit of 40, and each one stands for a full set of the records that a technology asks for. The next technologies chosen use it up first, so nothing is lost.
- Save version 11.
- For linked games this ends a part of decision 181, which promised them their old rules. It also ends what the test player does with Insight today.
- This replaces decision 9, and the sentence in `GAME_DESIGN.md` that there is no separate science item or lab.

### Done when

- A test proves that every stage can be reached without any research.
- Each technology changes production as stated, in a headless test. Records are accounted for like all items.
- A Lab says why it stands still: nothing chosen, a record missing, or no power.
- A save of every earlier version opens with its technologies and its credit.
- The guide suggests a Lab once, after stage 3, and never insists. The manual has pages for the Lab and the records.
- A scripted game with the mouse researches a technology, and its effect is seen.
- The benchmark meets its targets.

---

## Pictures for Astra

The exact prompts go into `docs/ASTRA_PROMPTS.md` once this is approved. The planets themselves are drawn by the game from their real maps.

| For | Pictures |
|---|---|
| Slice 1 | A background of deep space, a star in three colours, the rubble of a planet, and a sign for each of the six kinds |
| Slice 2 | The Research Lab standing still and working, the three records, 16 technology pictures, and a backdrop for the tree |

Slice 1 can be built meanwhile. Nothing is merged with stand-ins in it unless the owner says so.

## To be judged by playing

Every number here is a first value: ore for each tile, the patches, the costs of the technologies, the speed of a Lab and the credit for Insight.

## Left to the builder

Names of planets, commands and fields, the key of the Lab, where exactly old corruption lies, how orbits are drawn, the words of the hints, and the order of work.
