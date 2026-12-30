import { z } from 'zod';

/** Where a picture lies: which sheet, and its rectangle there in pixels. */
export interface Frame {
  sheet: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

const size = z.number().int().positive();
const place = z.number().int().nonnegative();

const atlasSchema = z.object({
  textures: z
    .array(
      z.object({
        image: z.string().min(1),
        size: z.object({ w: size, h: size }),
        frames: z.array(
          z.object({
            filename: z.string().min(1),
            frame: z.object({ x: place, y: place, w: size, h: size }),
            // A batch draws each picture whole and upright.
            rotated: z.literal(false),
            trimmed: z.literal(false),
          }),
        ),
      }),
    )
    .min(1),
});

/** Reads the list of sprite sheets: the image of each, and every picture by its name. */
export function readAtlas(json: unknown): {
  images: string[];
  frames: ReadonlyMap<string, Frame>;
} {
  const { textures } = atlasSchema.parse(json);
  const frames = new Map<string, Frame>();
  textures.forEach((texture, sheet) => {
    for (const { filename, frame } of texture.frames) {
      if (frames.has(filename)) throw new Error(`Two pictures are named ${filename}.`);
      if (frame.x + frame.w > texture.size.w || frame.y + frame.h > texture.size.h) {
        throw new Error(`The picture ${filename} reaches beyond its sheet.`);
      }
      frames.set(filename, { sheet, ...frame });
    }
  });
  return { images: textures.map((texture) => texture.image), frames };
}
