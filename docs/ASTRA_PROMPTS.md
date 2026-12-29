# Prompts for ChatGPT Astra

All of these pictures but those of the Demon Gate were made and are in the game since 2026-12-29. The prompts stay for making one again, or more in the same style. Visual rules: `ART_DIRECTION.md`.

| Priority | What | Pictures |
|---|---|---|
| 1 | Item icons, on every belt all the time | 17 |
| 2 | Ore deposits | 7 |
| 3 | Ground of the ash planet | 3 |
| 4 | Ground of the ice planet, Rime | 3 |
| 5 | Corrupted ground | 1 |
| 6 | The Demon Gate. **Still to be made** | 2 |

Warning signs, port arrows, smoke and sparks stay in code: they have to be simple and readable.

## How to use this

- Start every prompt with the style below.
- Ask for all items in one conversation, so that they match. Look at each one at thumbnail size.
- Put everything into one zip, with the folders and file names given here. Then run `npm run art:painted <folder>` and `npm run art`. A pack may hold only some of the pictures; the others stay as they are.

## Style, before every prompt

> Dark gothic industrial game art, smooth painted style, black iron, rust and dark bronze, low saturation, light from the north-west. Original design: no text, logos or known franchises. No pixel art.

## 1. Items

`items/<name>.png`, 1024 x 1024, transparent background.

> One single object, centred, filling 85% of the picture, seen from above at a slight angle. Very simple bold shape with a bright edge, readable at 24 pixels on a dark belt. No shadow, no base. The object: ...

| File | The object |
|---|---|
| `iron_ore.png` | pale silver-grey rock |
| `copper_ore.png` | green oxidised rock |
| `coal.png` | black rock with light edges |
| `stone.png` | tan rubble |
| `iron_plate.png` | stacked pale grey plates |
| `copper_plate.png` | stacked orange plates |
| `cog.png` | brass gear |
| `relay.png` | small green and black electrical part with bone-white pins |
| `steel.png` | blue-grey beam |
| `crystal.png` | cold blue crystal cluster |
| `resonator.png` | blue crystal held in a brass fork |
| `soul_essence.png` | glass jar with pale grey-green light and a brass lid |
| `refined_essence.png` | steel cartridge with a pale green slit |
| `soulsteel.png` | black steel bar with a pale glowing edge |
| `fettered_core.png` | red glowing ball in a black iron cage |
| `still_iron.png` | dull blue-grey ingot, no glow |
| `awakened_iron.png` | the same ingot as still iron, with a burning orange crack |

## 2. Deposits

`deposits/<name>.png`, 1024 x 1024, transparent background.

> Loose cluster of chunks half sunk into dark ground, seen from straight above, spread evenly over the picture, not touching the edges, soft ragged outline, no square border. The chunks: ...

| File | The chunks |
|---|---|
| `iron_ore.png` | pale silver-grey rock |
| `copper_ore.png` | green oxidised rock |
| `coal.png` | black rock with light edges |
| `stone.png` | tan rubble |
| `crystal.png` | cold blue crystals |
| `still_iron.png` | dull blue-grey metal, no glow |
| `soul_essence.png` | a mass grave: old stone slabs and disturbed earth, no bodies |

## 3 and 4. Ground

Square, at least 1024 x 1024, not transparent.

> Seamless repeating texture, seen from straight above, even lighting, no landmark that catches the eye. The ground: ...

| File | The ground |
|---|---|
| `planets/ash/open.png` | dark ash soil |
| `planets/ash/rough.png` | cracked black rock |
| `planets/ash/impassable.png` | lava under a dark crust with orange cracks |
| `planets/rime/open.png` | grey-blue snow |
| `planets/rime/rough.png` | cracked blue ice |
| `planets/rime/impassable.png` | a nearly black chasm |

## 5. Corruption

`corruption.png`, square, at least 1024 x 1024, not transparent.

> Seamless repeating texture of dark, skin-like ground with thin glowing red cracks, seen from straight above, even lighting.

## 6. The Demon Gate

Two pictures, 1024 x 1024, transparent background. The second is made from the first in the same conversation, so that nothing moves between them.

| File | State |
|---|---|
| `sprites/central/gate.png` | dark, not built |
| `sprites/central/gate_lit.png` | lit, built |

> One single building, centred, filling the width of the picture, seen from above at a slight angle, on a square black iron slab. A great lying ring of riveted black iron with bands of dull rust. Twelve equal curved horns of black steel with bone tips stand evenly around the ring and lean inwards. Thick chains tie the ring to four squat iron blocks at the corners. In the middle of each side is a low iron apron. Inside the ring a wide round shaft leads down, completely black. No glow anywhere. Nothing that looks like a face, a mouth, an eye or a figure. No symbols.

Then, for the lit one:

> The same picture, unchanged in every outline. Now the inside of the shaft glows dark blood red with thin brighter cracks, brightest at the rim and black in the centre, and thin red seams glow in the ring. A faint red light falls on the horns and the ring. No fire, no orange.

`npm run art:painted` takes them once `PAINTINGS` in `tools/art/paintedSprites.ts` has an entry `gate`, 6 tiles wide, with the measured bounds of the picture, and `paintedSprites()` makes its eight frames from both states. Until then the game shows the one drawn in code.
