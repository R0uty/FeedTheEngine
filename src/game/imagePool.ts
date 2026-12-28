import type Phaser from 'phaser';

export const SPRITES = 'sprites';

/** Images that are used anew for every frame. Those not needed are hidden. */
export class ImagePool {
  readonly #scene: Phaser.Scene;
  readonly #depth: number;
  readonly #blend: Phaser.BlendModes;
  readonly #images: Phaser.GameObjects.Image[] = [];
  #used = 0;
  #shown = 0;

  constructor(scene: Phaser.Scene, depth: number, blend: Phaser.BlendModes) {
    this.#scene = scene;
    this.#depth = depth;
    this.#blend = blend;
  }

  begin(): void {
    this.#used = 0;
  }

  /** The next image, with its middle at a place in the world. */
  next(frame: string, x: number, y: number): Phaser.GameObjects.Image {
    const image = (this.#images[this.#used] ??= this.#scene.add
      .image(0, 0, SPRITES, frame)
      .setDepth(this.#depth)
      .setBlendMode(this.#blend));
    this.#used += 1;
    if (image.frame.name !== frame) image.setFrame(frame);
    return image.setPosition(x, y).setVisible(true);
  }

  end(): void {
    for (let i = this.#used; i < this.#shown; i++) this.#images[i]?.setVisible(false);
    this.#shown = this.#used;
  }
}
