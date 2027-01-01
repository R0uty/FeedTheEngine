// How the sheet with the heights of buildings is to be read. `tools/art/heights.ts` writes it.

export const RELIEF_IMAGE = 'relief.png';
/** World pixels for each of its pixels, in both directions. */
export const RELIEF_SCALE = 2;
/** What the sheet holds for the ground. Each step is one world pixel up. Less lies below the ground. Pits
 * are a multiple of 8 deep, so that there is a slice at their floor however few there are. */
export const GROUND_LEVEL = 64;
/** How far north-west of the picture of its building that of a shadow begins, in world pixels. */
export const SHADOW_START = 12;

/** These are painted from the front. Their picture stands up as a whole, leaning back from its foot. */
export const UPRIGHT: ReadonlySet<string> = new Set(['power_pole', 'infernal_pole']);
/** How high such a picture stands at its upper edge, in world pixels. */
export const UPRIGHT_HEIGHT = 80;

/** The names of the two pictures of a building on that sheet. */
export const heightName = (type: string) => `height-${type}`;
export const shadowName = (type: string) => `shadow-${type}`;
/** Of each part of a shadow that its building does not hide. Together they leave out what it does. */
export const shadowPart = (type: string, part: number) => `${shadowName(type)}-${part}`;
