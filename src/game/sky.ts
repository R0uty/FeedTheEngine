import { COLORS, hex } from './colors';
import type { Colour } from './render/ballLight';
import type { SkyColours } from './render/capPass';

const colour = (name: keyof typeof COLORS): Colour => {
  const value = hex(COLORS[name]);
  return [(value >> 16) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255];
};

/** What is around every planet. */
export const SKY: SkyColours = { space: colour('iron'), star: colour('bone') };
