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
| Blood red | Corruption and infernal energy only |
| Bone white | Highlights and text |
| Cold blue | Advanced technology |

Keep saturation low. Red must mean something when it appears. Status must not rely on colour alone: add an icon or shape.

## Machines

Each has a purpose you can recognise from its silhouette at minimum zoom: extractors drill, furnaces burn, assemblers move, generators turn. Animation follows simulation state, so a stopped machine looks stopped.

## Production

- Until Milestone 5, use simple flat shapes in palette colours at the correct size, clearly placeholders.
- Tools: Aseprite, Krita and Blender.
- AI-generated concept images are reference, not finished sprites.
- Record the source and licence of every asset in `public/assets/CREDITS.md`.
