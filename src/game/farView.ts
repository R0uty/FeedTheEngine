import type { WorldMap } from '../world/generateWorld';
import { hashUnit } from '../world/noise';
import type { FarewellPicture } from './farewell';
import { COLORS } from './colors';
import { Globe } from './globe';
import { paintPlanet } from './planetPicture';
import type { Scenery } from './scenery';

/** What the bars above and below cover, in pixels. */
const BARS = { above: 57, below: 112 };
/** The globe is soft enough that more pixels would not be seen. */
const MOST_PIXELS = 900;
const STARS = 420;
/** The picture of the planet comes from so much closer when it is about to break up. */
const CLOSER = 3;
/**
 * How far the breaking planet lurches, in pixels, and how slowly, in milliseconds. Any faster, and the
 * edges of its bright cracks would make much of the screen flash more than three times a second.
 */
const SHAKE = 14;
const LURCH = { x: 380, y: 530 };

/** The whole planet among the stars, in place of the ground. */
export class FarView {
  readonly #box = document.createElement('div');
  readonly #stars = document.createElement('canvas');
  /** The light of a planet that breaks. */
  readonly #flash = document.createElement('div');
  readonly #canvas = document.createElement('canvas');
  readonly #parent: HTMLElement;
  #globe: Globe | null = null;
  #shown = '';
  #size = '';

  constructor(parent: HTMLElement) {
    this.#box.dataset.globe = '';
    this.#box.hidden = true;
    Object.assign(this.#box.style, { position: 'absolute', inset: '0' });
    Object.assign(this.#canvas.style, {
      position: 'absolute',
      inset: `${BARS.above}px 0 ${BARS.below}px`,
      margin: 'auto',
    });
    Object.assign(this.#flash.style, { position: 'absolute', inset: '0', opacity: '0' });
    Object.assign(this.#stars.style, { display: 'block', width: '100%', height: '100%' });
    // A lost graphics context may take them too.
    this.#stars.addEventListener('contextrestored', () => (this.#size = ''));
    this.#flash.style.background = COLORS.bone;
    this.#box.append(this.#stars, this.#canvas, this.#flash);
    this.#parent = parent;
  }

  hide(): void {
    this.#box.hidden = true;
    // A picture that was hidden may be gone.
    this.#globe?.refresh();
  }

  /** `key` changes whenever the picture has to be painted again. */
  frame(
    world: WorldMap,
    scenery: Scenery,
    isSeen: (x: number, y: number) => boolean,
    key: string,
    nowMs: number,
    isCalm: boolean,
    farewell: FarewellPicture | null = null,
    /** Whether the planet was in view before the farewell, which then does not start on the ground. */
    wasAfar = false,
  ): void {
    if (this.#box.hidden) {
      this.#box.hidden = false;
      // Not before someone wants to see it.
      // First of all: it lies over the canvas of the world, which has no position, and under the notice.
      if (!this.#box.isConnected) this.#parent.prepend(this.#box);
      if (!this.#globe) {
        // If the browser refuses, it may not the next time.
        this.#shown = '';
        this.#globe = Globe.on(this.#canvas);
      }
    }
    this.#resize();
    if (key !== this.#shown) {
      this.#shown = key;
      const isHome = world.planet === 'home';
      this.#globe?.show(paintPlanet(world, scenery, isSeen), world.radius, scenery, isHome);
    }
    if (farewell) this.#shatter(wasAfar ? { ...farewell, zoom: 1 } : farewell, nowMs, isCalm);
    this.#globe?.frame(nowMs, isCalm, farewell);
  }

  /** Comes into view over the ground, and then breaks up. */
  #shatter({ zoom, flash, shake }: FarewellPicture, nowMs: number, isCalm: boolean): void {
    this.#box.style.opacity = String(Math.min(zoom * 1.6, 1));
    const scale = isCalm ? 1 : 1 + CLOSER * (1 - zoom);
    const x = Math.sin(nowMs / LURCH.x) * SHAKE * shake;
    const y = Math.sin(nowMs / LURCH.y + 1) * SHAKE * shake;
    this.#canvas.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    this.#flash.style.opacity = String(flash * 0.85);
  }

  #resize(): void {
    // Not rounded, as in WorldView.
    const { width, height } = this.#box.getBoundingClientRect();
    const ratio = devicePixelRatio;
    const size = `${width},${height},${ratio}`;
    if (size === this.#size) return;
    this.#size = size;
    const side = Math.max(Math.min(width, height - BARS.above - BARS.below), 100);
    this.#canvas.style.width = this.#canvas.style.height = `${side}px`;
    this.#canvas.width = this.#canvas.height = Math.min(side * ratio, MOST_PIXELS);
    this.#globe?.refresh();
    this.#stars.width = Math.round(width * ratio);
    this.#stars.height = Math.round(height * ratio);
    const context = this.#stars.getContext('2d');
    if (!context) return;
    context.fillStyle = COLORS.iron;
    context.fillRect(0, 0, this.#stars.width, this.#stars.height);
    context.scale(ratio, ratio);
    context.fillStyle = COLORS.bone;
    for (let i = 0; i < STARS; i++) {
      const roll = (salt: number) => hashUnit(i, salt, 83);
      context.globalAlpha = 0.2 + 0.6 * roll(3);
      const dot = 1 + roll(4) ** 4 * 1.6;
      context.fillRect(roll(1) * width, roll(2) * height, dot, dot);
    }
  }
}
