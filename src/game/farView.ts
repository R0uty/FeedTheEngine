import type { WorldMap } from '../world/generateWorld';
import { hashUnit } from '../world/noise';
import { COLORS } from './colors';
import { Globe } from './globe';
import { paintPlanet } from './planetPicture';
import type { Scenery } from './scenery';

/** What the bars above and below cover, in pixels. */
const BARS = { above: 57, below: 112 };
/** The globe is soft enough that more pixels would not be seen. */
const MOST_PIXELS = 900;
const STARS = 420;

/** The whole planet among the stars, in place of the ground. */
export class FarView {
  readonly #box = document.createElement('div');
  readonly #stars = document.createElement('canvas');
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
    this.#box.append(this.#stars, this.#canvas);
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
  ): void {
    this.#box.hidden = false;
    // Not before someone wants to see it.
    if (!this.#box.isConnected) {
      this.#parent.append(this.#box);
      this.#globe = Globe.on(this.#canvas);
    }
    this.#resize();
    if (key !== this.#shown) {
      this.#shown = key;
      const isHome = world.planet === 'home';
      this.#globe?.show(paintPlanet(world, scenery, isSeen), world.radius, scenery, isHome);
    }
    this.#globe?.frame(nowMs, isCalm);
  }

  #resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#box;
    const size = `${width},${height}`;
    if (size === this.#size) return;
    this.#size = size;
    const side = Math.max(Math.min(width, height - BARS.above - BARS.below), 100);
    this.#canvas.style.width = this.#canvas.style.height = `${side}px`;
    this.#canvas.width = this.#canvas.height = Math.min(side * devicePixelRatio, MOST_PIXELS);
    this.#globe?.refresh();
    [this.#stars.width, this.#stars.height] = [width, height];
    const context = this.#stars.getContext('2d');
    if (!context) return;
    context.fillStyle = COLORS.iron;
    context.fillRect(0, 0, width, height);
    context.fillStyle = COLORS.bone;
    for (let i = 0; i < STARS; i++) {
      const roll = (salt: number) => hashUnit(i, salt, 83);
      context.globalAlpha = 0.2 + 0.6 * roll(3);
      const dot = 1 + roll(4) ** 4 * 1.6;
      context.fillRect(roll(1) * width, roll(2) * height, dot, dot);
    }
  }
}
