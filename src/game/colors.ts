/** Palette from docs/ART_DIRECTION.md, for what the game draws itself. */
export const COLORS = {
  iron: '#121214',
  copper: '#4f7d6d',
  furnace: '#e0782a',
  bone: '#e4dccb',
  /** Soul Essence and what is made from it. */
  pale: '#ced8c4',
  /** Infernal power only. */
  blood: '#b3242c',
} as const;

/** A colour of the palette as 0xRRGGBB. */
export const hex = (color: string): number => Number.parseInt(color.slice(1), 16);
