import Phaser from 'phaser';

const COUNT = 10_000;

/** Development only (`?benchmark`): moves 10,000 sprites over the map, all of them in view. */
class SpriteBenchmark extends Phaser.Scene {
  #sprites: Phaser.GameObjects.Image[] = [];

  constructor() {
    super('benchmark');
  }

  create(): void {
    const { width, height } = this.scale;
    this.#sprites = Array.from({ length: COUNT }, () =>
      this.add
        .image(Math.random() * width, Math.random() * height, 'building-conveyor')
        .setDisplaySize(16, 16),
    );
  }

  override update(_time: number, elapsedMs: number): void {
    const { width } = this.scale;
    for (const sprite of this.#sprites) sprite.x = (sprite.x + elapsedMs * 0.08) % width;
  }
}

export function startSpriteBenchmark(game: Phaser.Game): void {
  game.scene.add('benchmark', SpriteBenchmark, true);
}
