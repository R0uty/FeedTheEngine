import Phaser from 'phaser';
import { TILE_SIZE } from '../shared/grid';
import { SPRITES } from './imagePool';

const KEY = 'light';
/** One pixel of light for so many of the screen. Light is soft, so nobody can tell. */
const COARSE = 8;

/** Darkens the world, except where something shines. A small picture of the light is laid over it. */
export class LightLayer {
  readonly #texture: Phaser.Textures.DynamicTexture;
  readonly #image: Phaser.GameObjects.Image;
  #zoom = 1;
  #left = 0;
  #top = 0;

  constructor(scene: Phaser.Scene, depth: number) {
    const texture = scene.textures.addDynamicTexture(KEY, 16, 16, false);
    if (!texture) throw new Error('No room for the light');
    texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.#texture = texture;
    this.#image = scene.add
      .image(0, 0, KEY)
      .setOrigin(0, 0)
      .setDepth(depth)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
  }

  /** `left` and `top` are the corner of the screen in the world. */
  begin(
    left: number,
    top: number,
    zoom: number,
    width: number,
    height: number,
    ambient: number,
  ): void {
    [this.#left, this.#top, this.#zoom] = [left, top, zoom];
    // One more on each side, so that the edge never shows.
    const [w, h] = [Math.ceil(width / COARSE) + 2, Math.ceil(height / COARSE) + 2];
    if (this.#texture.width !== w || this.#texture.height !== h) {
      this.#texture.setSize(w, h, false);
      this.#image.setTexture(KEY);
    }
    this.#texture.fill(ambient, 1);
    const unit = COARSE / zoom;
    this.#image.setPosition(left - unit, top - unit).setScale(unit);
  }

  /** `frame` is a round picture that is as wide as `radius` says, whatever its own size. */
  add(
    x: number,
    y: number,
    radius: number,
    colour: number,
    strength: number,
    frame = 'glow',
  ): void {
    const scale = this.#zoom / COARSE;
    this.#texture.stamp(SPRITES, frame, (x - this.#left) * scale + 1, (y - this.#top) * scale + 1, {
      tint: colour,
      alpha: Math.min(strength, 1),
      scale: (radius * scale * 2) / this.#texture.manager.getFrame(SPRITES, frame).width,
      // Many lights together stay warm. Added up, they would turn yellow.
      blendMode: Phaser.BlendModes.SCREEN,
    });
  }

  /** Lays a picture of the whole map over the light so far, with one pixel for each tile. */
  cover(texture: string): void {
    const scale = this.#zoom / COARSE;
    this.#texture.stamp(texture, undefined, 1 - this.#left * scale, 1 - this.#top * scale, {
      originX: 0,
      originY: 0,
      scale: TILE_SIZE * scale,
    });
  }

  end(): void {
    this.#texture.render();
  }
}
