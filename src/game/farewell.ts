// When what happens while a planet breaks up. Drawn by farView.ts and globe.ts, and for a planet with a
// belt by render/breakPass.ts.

/** With calmer effects, there is less to see. */
export const FAREWELL_MS = 9000;
export const CALM_FAREWELL_MS = 4000;

/** Shares of that time: until the planet is seen from afar, and until it breaks. */
const DRAWN_BACK = 0.25;
const BREAKS_AT = 0.68;
/** How far the cracks are open when it breaks. After that, it falls into dark. */
export const BREAKS = 0.6;

/** A single flash: up in a moment, and slowly down. */
const FLASH_UP_MS = 160;
const FLASH_DOWN_MS = 1500;

/** Each from 0 to 1, but for the time. */
export interface FarewellPicture {
  /** Milliseconds since it began. */
  readonly ms: number;
  /** From where the player was to the view of the whole planet. */
  readonly zoom: number;
  /** From a whole planet to none. */
  readonly crack: number;
  readonly flash: number;
  readonly shake: number;
}

const share = (value: number, from: number, to: number) =>
  Math.min(Math.max((value - from) / (to - from), 0), 1);
const smooth = (t: number) => t * t * (3 - 2 * t);

export function farewellAt(ms: number, calm: boolean): FarewellPicture {
  const length = calm ? CALM_FAREWELL_MS : FAREWELL_MS;
  const [afar, breaks] = [length * DRAWN_BACK, length * BREAKS_AT];
  const opening = smooth(share(ms, afar, breaks));
  const falling = share(ms, breaks, length);
  const flash = share(ms, breaks, breaks + FLASH_UP_MS);
  const fading = share(ms, breaks + FLASH_UP_MS, breaks + FLASH_UP_MS + FLASH_DOWN_MS);
  return {
    ms: Math.min(ms, length),
    zoom: smooth(share(ms, 0, afar)),
    crack: opening * BREAKS + falling * (1 - BREAKS),
    flash: calm ? 0 : flash * (1 - fading) ** 2,
    shake: calm ? 0 : opening * (1 - falling) ** 2,
  };
}

/**
 * How far the breaking planet lurches, in pixels, and how slowly, in milliseconds. Any faster, and the
 * edges of its bright cracks would make much of the screen flash more than three times a second.
 */
const LURCH = { by: 14, x: 380, y: 530 };

/** To the right and down, in pixels of the screen. */
export function lurchAt(ms: number, shake: number): { x: number; y: number } {
  return {
    x: Math.sin(ms / LURCH.x) * LURCH.by * shake,
    y: Math.sin(ms / LURCH.y + 1) * LURCH.by * shake,
  };
}

/** How strong the flash is at its brightest. The planet can still be seen through it. */
export const FLASH = 0.85;

/** How far the cracks have opened, and after that how far it has fallen apart, each from 0 to 1. */
export const breakingAt = ({ crack }: FarewellPicture) => ({
  opening: share(crack, 0, BREAKS),
  falling: share(crack, BREAKS, 1),
});

/** Runs with the frames that are shown, so a hidden tab holds it. */
export class Farewell {
  readonly #isCalm: boolean;
  #ms = 0;
  #last: number | null = null;

  constructor(isCalm: boolean) {
    this.#isCalm = isCalm;
  }

  get now(): FarewellPicture {
    return farewellAt(this.#ms, this.#isCalm);
  }

  get isOver(): boolean {
    return this.#ms >= (this.#isCalm ? CALM_FAREWELL_MS : FAREWELL_MS);
  }

  frame(nowMs: number): void {
    if (this.#last !== null) this.#ms += nowMs - this.#last;
    this.#last = nowMs;
  }

  /** The time until the next frame does not count, as nobody saw it. */
  hold(): void {
    this.#last = null;
  }
}
