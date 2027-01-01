# Art direction

Dark, monumental, industrial. Gothic structures, ancient foundries, volcanic ground, ash and smoke. The environment should feel enormous, not decorated.

## Projection and size

- Top-down orthographic view on a square grid, with sprites drawn at a slight angle so walls and height show.
- 64 x 64 pixels per tile at 1x zoom. Sprites may extend above their footprint, never below or to the sides.
- Light comes from the north-west in every sprite.
- **Belts have four directions. Machines have one sprite,** and port markers show their rotation. This avoids drawing every machine four times.
- The Engine carries the sense of scale. It is the largest thing on screen and visible from far away.

## Palette

| Colour | Use |
|---|---|
| Black iron | Main structures |
| Charcoal | Terrain |
| Dark bronze | Machinery |
| Oxidised copper | Pipes and infrastructure |
| Furnace orange | Heat and active production |
| Blood red | Corruption and infernal energy only: infernal generators, poles, wires and forges at work, Demon Engines, the Demon Gate once it is built, Fettered Cores and corrupted ground. Not the Engine |
| Bone white | Highlights and text |
| Pale grey-green | Soul Essence and what is made from it, in jars, cartridges and seams, the light of Blight Beacons, and the Engine from stage 7 |
| Cold blue | Advanced technology: Crystal, what is made from it, and the Engine from stage 5. On Rime, ice |
| Pale grey-blue | Rime only: snow, and Still Iron, which has no glow |

Structures are black iron with bands of dull rust; brighter bronze and brass are for what moves, and for hubs and rivets.

Keep saturation low. Red must mean something when it appears. Status must not rely on colour alone: add an icon or shape.

## Light and air

- **The world is dark and fire lights it.** Everything that burns or shines lights the ground around it: furnaces, lava, the Engine, infernal machines, Blight Beacons and Heaters. The Core has a steady lamp, so a new game does not begin in the dark.
- It must stay readable. Where nothing burns, more than half of the light remains, and Rime is lighter than Cinder.
- Ash drifts over Cinder and snow over Rime, with banks of smoke low over the ground. All of it stops in a pause.
- "Calmer effects" gives more light and less smoke, and takes away ash, snow, sparks and flicker. The end of a planet then has no flash and no shaking.
- **No part of the screen flashes more than three times a second,** at any setting. The end of a planet has a single flash, and it lurches slowly, because bright cracks that shake quickly flash as well.
- The numbers are in `src/game/mood.ts` and `src/game/effects.ts`.

## Machines

Each has a purpose you can recognise from its silhouette at minimum zoom: extractors drill, furnaces burn, assemblers move, generators turn. Demon Engines look alive and held by force: jaws, ribs, horns and chains, without blood or bodies. Tall stacks, thin spires, thick pipes, chains and round arches tie them together, but each keeps its own outline: an Extractor has a rope drum, only what burns has a lit barred arch.

**Nothing but a Demon Engine may look like a face or a figure.** Two lit windows above an opening are enough to make one, so look at every new machine at half size. No cog as an emblem.

**The Demon Gate** is a ring of black iron, chained at four corners, with twelve equal horns around a middle that leads down. The middle is black until the Gate is built up, then dark red and darkest in its centre, and it breathes slower than anything else.

Animation follows simulation state, so a stopped machine looks stopped.

## Production

- **Buildings, conveyors, items, ore and ground are painted. Marks and effects are drawn from solid shapes in code** by the project's own renderer in `tools/art`, with one light from the north-west. `npm run art` writes both to the sheets in `public/assets`; never edit those by hand.
- **Painted buildings** lie in `tools/art/painted`, one to three pictures each. `tools/art/paintedSprites.ts` makes the frames from them: fires flicker between the dark and the lit picture, wheels, cogs and drills turn, crates fill a Storage, and the Engine lights up part by part over its fifteen stages.
- **On a ball, buildings stand up from the ground.** All but conveyors, which are too many and would hide things. Both Extractors, the Maw, the Demon Gate and the Demon Forge have pits that reach 40 to 56 below the ground. Splitters and Junctions are low boxes. Poles are painted from the front, so their picture stands as a whole, leaning back from its foot, with the wires at its top. Items lie a little above their conveyor, with a small shadow. `tools/art/heights.ts` says how high each point of a painting is, in world pixels: a tile has 64, and nothing is higher than 120, or it would hide too much. The painted southern wall rises from its foot to its top, and sides that no picture shows are the edge of the roof drawn out downwards, darker towards the foot. Shadows fall to the south-east. Fire and smoke start as high as the mouth or chimney they come from.
- **Conveyors are laid from painted parts** by `tools/art/paintedBelts.ts`: the tread of the painted junction and the riveted frame of the painted Storage, along every way that items take. Every second chevron is brighter, so that the direction shows from afar. Splitters and junctions are solid shapes with painted grain and pale arrows. Whole paintings of them would have to come with bends and merges in four directions, join without a gap, and show their arrows at 64 pixels.
- A new picture of a building may move its chimney or fire. Smoke, light, sparks and wires start at the places in `src/game/effects.ts`, so measure them again.
- **Items and ore** come from `tools/art/paintedItems.ts`. Items are judged on a conveyor at half size: coal stays black and iron pale, steel is bluer than iron plates. The ore of a deposit is one field that goes on across its tiles and repeats every four; it ends exactly at the border of the deposit, because an Extractor has to be placed by it.
- `tools/art/sprites.ts` holds marks, effects and the shapes that buildings, conveyors and items fall back to without a painting, `tools/art/ground.ts` the borders of the ground, deposits and corruption. `src/game/look.ts` and `src/game/ground.ts` choose which picture is shown.
- The brightest thing on screen is the Engine, once it burns. Lava, ore and items stay below it.
- Corruption lies on the ground as dark skin with thin red cracks. Terrain stays visible through it, and deposits lie on top.
- **A planet can be green** in place of ash and lava: moss, mossy rock and still, dark teal water with a pale line along the shore. Nothing on it glows but what the player burns. Its air is pale green, and pollen drifts in place of ash. `src/game/scenery.ts` names the looks, and every table of colours has an entry for each.
- Rime is lighter than Cinder and has no warm colour of its own, so everything warm there was brought by the player. The dead Engine has the build of the living one, without any light. Awakened Iron is the same grey with fire in a seam.
- A round planet ends in a smooth edge: the ground falls into shade, then a thin line of air, orange on Cinder, pale green on a green planet and blue on Rime, then black space with few stars. No tile that can be built on is cut.
- From afar the planet is a ball, lit from the north-west like everything else, with a night side on which only lava glows, and on a planet with a belt also what the player burns. The Engine is the brightest point on it, but not yet in its first stages on a planet with a belt (below). What nobody has seen is darker, and the caps are lost in that dark towards the poles.
- **A planet with a belt** has a wild cap at each pole that nobody can build on: crusts of dark rock on what is molten on a planet of ash, plates of old ice with deep cracks on a green one. A shader draws them, and they fray over the outermost three rows of the belt, which are always lava or water. The ice is much darker than real ice, as the Engine has to be the brightest thing, also from afar. Only the small fire of its first stages, when it lies on the night side, does not outshine the day side yet.
- **It is day everywhere close to the ground of such a planet.** Night comes in from the south-east while the camera draws back, from an altitude of 1.5 radii until the whole planet is in view. Fire and lava glow through it, and the rock around them does not.
- **At its end such a planet bursts from the place of the Engine.** Thin glowing cracks start there and run around the ball. They widen, and the plates between them stand up out of what burns inside. After the one flash, the plates fly apart, first and fastest where the Engine stood, each with the ground and the buildings that were on it, and dark broken rock below. The fire inside dies in patches, and at last there is dark rubble among the stars. With calmer effects there is no flash and no lurching.
- **The star map** shows the same balls, small and still, in a row beside their star, on almost black space. A planet that is gone is dark rubble. Each kind has a sign, which always stands beside its name (`src/ui/KindSign.tsx`), as it is hard to read when small. The star, the rubble, the signs and the background are painted.
- **The tech tree** stands on dark iron plates, darkened further in `src/app/styles.css`, as thin lines and pale text lie on them. Each technology has a painted object of its own. The Research Lab glows bone white in its lens while it works, and the records are lighter than painted, as they are dark things on a dark tread.
- Ground that was never in sight is nearly black. The dusk lies on the last tiles in sight, so that no hidden ore can lie in it unnoticed.
- Ground and corruption repeat every eight tiles, so nothing in them may catch the eye. `tools/art/painted.ts` makes painted ground lighter or darker, to fit the light of the game.
- **Sounds are computed in code** by `src/game/synth.ts`: low, heavy and metallic, with a heartbeat for the Engine that is faster and fuller at every stage.
- **Painted pictures** come in packs from the owner, made with ChatGPT Astra. `npm run art:painted <folder>` turns them into the files of the game; `tools/art/painted.ts` lists them, and `PAINTINGS` in `tools/art/paintedSprites.ts` the buildings, after which `npm run art` follows. The style is smooth, dark and lit by fire, never pixel art. Look at each one at the size it has in the game, and for rule 11 in `AGENTS.md`, before it goes in. Other generated images are reference, not finished sprites. The prompts for them are in `ASTRA_PROMPTS.md`.
- **The menu** shows the painted Engine on the right, and the text stands on the dark left of the picture. Another picture has to leave the same room.
- **Two fonts.** Graduate (`font-title`) has the cut corners of the painted title and stands for names: menu entries, headings and the name of the game. It has one weight and capitals only, so numbers, notes and longer texts stay in the plain font of the system.
- **Panels** are iron plates in a bronze frame, and buttons are smaller plates of the same kind: `panel`, `plate` and `entry` in `src/app/styles.css`. Their corners and ends keep their shape and the middle is stretched, so it has to be painted plain. Labels are always real text, only the title is a picture. An entry of the menu glows orange under the pointer and is pushed in when pressed. What is locked keeps a thin, dashed line. The bars at the top and bottom stay plain: they are too thin for the corners.
- **Tools** are tiles with the picture of the building, and items stand beside their names in words. The build bar never needs more than one row, also in a linked game, which has one more: without room the names go first, and stay in the tooltip. Signs on buttons are drawn as lines in `src/ui/Icon.tsx`, and each has its word as label and tooltip.
- **The Demonsmith** leans on the right edge of the build bar and looks over it. He says the next step, covers no control, lets the pointer through, and is left out in a small window or by a setting. He is a smith: hammer, leather and furnace. No red robe, no staff with a cog and no holy signs, which would bring him close to what rule 11 in `AGENTS.md` forbids.
- Record the source and licence of every asset in `public/assets/CREDITS.md`.
