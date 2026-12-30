# Prompts for ChatGPT Astra

The pictures of parts 1 to 5, 7 and 9 were made and are in the game. Those of the Demon Gate and of part 8 are still to be made. The prompts stay for making one again, or more in the same style. Visual rules: `ART_DIRECTION.md`.

| Priority | What | Pictures |
|---|---|---|
| 1 | Item icons, on every belt all the time | 17 |
| 2 | Ore deposits | 7 |
| 3 | Ground of the ash planet | 3 |
| 4 | Ground of the ice planet, Rime | 3 |
| 5 | Corrupted ground | 1 |
| 6 | The Demon Gate. **Still to be made** | 2 |
| 7 | Menu, panels and buttons | 6 |
| 8 | The star system. **Still to be made, needed first** | 11 |
| 9 | The Research Lab and the tech tree | 22 |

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

## 7. Menu, panels and buttons

Transparent background, seen straight from the front, perfectly level. Attach a screenshot of the menu, and ask for a preview of all parts together at the end. The three large buttons must have exactly the same outline, so the second and third are made from the first in the same conversation. `tools/art/painted.ts` cuts them at fixed places: if a new picture lies elsewhere, measure it again.

> No skulls, faces, figures or symbols, no red, no shadow outside the object. The part: ...

| File | Size | The part |
|---|---|---|
| `interface/button.png` | 1536 x 1024 | one wide button, 1440 x 180: a plate of black iron with a worn dark bronze edge, a forged cap with one rivet and a short spike at each end, and between the caps one plain, dark, even band with straight edges and no text |
| `interface/button_hover.png` | 1536 x 1024 | the same, unchanged in every outline, with a thin line of furnace orange along the inside of the edge |
| `interface/button_pressed.png` | 1536 x 1024 | the same as the first, unchanged in every outline, pushed in and darker, with a dim glow in the rivets |
| `interface/button_small.png` | 1536 x 1024 | a simpler button, 1200 x 400, for 24 pixels of height: a bold bronze edge with cut corners, no spikes or rivets, plain dark middle |
| `interface/panel.png` | 1024 x 1024 | a square frame up to 25 pixels from each side: four riveted corner pieces of at most 160 x 160, straight narrow rails that are the same all along, and an almost black, even plate inside |
| `interface/title.png` | 1536 x 1024 | the words FEED THE ENGINE in one line, 1440 wide, heavy capital letters of worn bronze and black iron, with a faint orange glow in the cracks of ENGINE |

## 8. The star system

The planets are drawn by the game from their real maps, so none are painted. Ask for a preview of all parts together at the end: the star at the far left, six dark planets in a row to the right.

`starmap/background.png`, 1536 x 1024, not transparent.

> Deep space behind a map: almost black, with very faint clouds of soot brown and cold grey and a few tiny, dim stars. Even and calm, so that pale text and planets can be read anywhere on it. No planet, no sun, no bright spot, no lines.

Three stars, 1024 x 1024, transparent background. The second and third are made from the first in the same conversation, unchanged in size and position.

> One single dying star seen from the front, perfectly round, centred, filling 70% of the picture, with a dark crust that is broken by glowing cracks, and a thin soft glow around it that fades out completely before the edge of the picture. No face, no rays, no lens flare. The colour: ...

| File | The colour |
|---|---|
| `starmap/star_ember.png` | furnace orange |
| `starmap/star_pale.png` | bone white |
| `starmap/star_cold.png` | cold blue |

`starmap/rubble.png`, 1024 x 1024, transparent background.

> The remains of one destroyed planet, centred, together roughly as round as the planet was and filling 80% of the picture: a dozen large dark broken pieces of crust and a haze of small stones, with a last dim ember glow deep between them. Lit from the north-west. No explosion, no flames.

Six signs, 1024 x 1024, transparent background, all in one conversation so that they match.

> One small sign for a map, seen straight from the front: a round plate of black iron with a thin worn bronze edge, the same in all six, filling 90% of the picture. On it one very simple bold raised shape, readable at 32 pixels. No letters, no skulls, no faces, no cogs. The shape: ...

| File | The shape |
|---|---|
| `starmap/kind_ordinary.png` | one plain bone-white ring |
| `starmap/kind_rich.png` | a heap of three pale ore chunks |
| `starmap/kind_crystal.png` | one cold blue crystal |
| `starmap/kind_burial.png` | one pale grey-green old grave slab |
| `starmap/kind_quiet.png` | one calm horizontal line above two shorter ones, bone white |
| `starmap/kind_scarred.png` | three slanting dark red cracks |

## 9. The Research Lab and the tech tree

These came on one sheet of 1536 x 1024 and were cut apart. That is enough for everything but the background, which was 684 pixels wide and is soft in a large window.

The Lab: two pictures, 1024 x 1024, transparent background. The second is made from the first in the same conversation, so that nothing moves between them.

| File | State |
|---|---|
| `sprites/lab.png` | standing still, dark |
| `sprites/lab_lit.png` | working |

> One single building, centred, filling the width of the picture, seen from above at a slight angle, on a square black iron slab. A squat archive vault of riveted black iron with bands of dull rust: a low round roof with a large round reading lens of dark glass in a bronze ring, rows of small iron drawers along the walls, two thin pipes and one short spire at the back. No glow anywhere. Nothing that looks like a face or an eye. No symbols, no cogs, no letters.

Then, for the working one:

> The same picture, unchanged in every outline. Now the lens glows with a soft bone-white light, and thin pale light shows between a few drawers. No fire, no red.

Three records, in the style and with the prompt of part 1:

| File | The object |
|---|---|
| `items/field_record.png` | a thick bundle of tan paper tied with a dark strap |
| `items/deep_record.png` | a stack of thin dark metal plates with a cold blue edge |
| `items/bound_record.png` | a closed heavy black book with iron bands and a pale green seam |

`interface/tree_background.png`, 1536 x 1024, not transparent.

> A wall of an old archive behind a chart: almost black iron plates with very faint rivets and seams, even and calm, so that pale text can be read anywhere on it. Slightly lighter in the middle. No object, no lines, no symbols.

Technology pictures, `technologies/<name>.png`, 1024 x 1024, transparent background, all in one conversation.

> One single object, centred, filling 85% of the picture, seen at a slight angle. Very simple bold shape with a bright edge, readable at 48 pixels on a dark plate. No shadow, no base, no frame. The object: ...

| File | The object |
|---|---|
| `sharper_drills.png` | a heavy steel drill head with a bright cutting edge |
| `deeper_seams.png` | a cut block of dark ground with three pale ore layers, the lowest the thickest |
| `last_scrapings.png` | a worn iron scraper with a small heap of ore crumbs |
| `hotter_fires.png` | a barred furnace arch with a very bright orange fire |
| `cast_cogs.png` | a casting mould with three brass cogs |
| `tighter_gears.png` | two brass cogs that mesh closely |
| `slow_burning.png` | one large lump of coal with a small steady orange glow inside |
| `long_vigil.png` | an iron lantern with a pale green flame |
| `storage.png` | an open iron-bound crate, filled to the top |
| `wider_gate.png` | a dark iron ring pulled apart by four chains, with a dim red middle |
| `swifter_rites.png` | an iron hammer above a pale green glowing bar |
| `rationing.png` | a steel cartridge with a pale green slit, held by an iron clamp |
| `seasoned_iron.png` | a thick black iron plate with old, dull red cracks, unbroken |
| `containment_order.png` | a short iron post with a chain around a small patch of red cracked ground |
| `deeper_holds.png` | the open cargo hold of a heavy iron barge |
| `banked_embers.png` | an iron brazier with embers covered by ash |
