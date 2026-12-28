import Phaser from 'phaser';
import { TILE_SIZE } from '../shared/grid';
import { GROUND_GAP } from './ground';

const COUNT = 10_000;

/** Development only (`?benchmark`): moves 10,000 sprites over the map, all of them in view. */
class SpriteBenchmark extends Phaser.Scene {
  #sprites: Phaser.GameObjects.Image[] = [];

  constructor() {
    super('benchmark');
  }

  /** Its own copy, as the world may still be loading. */
  preload(): void {
    const size = {
      frameWidth: TILE_SIZE,
      frameHeight: TILE_SIZE,
      margin: GROUND_GAP,
      spacing: GROUND_GAP * 2,
    };
    this.load.spritesheet('benchmark', `${import.meta.env.BASE_URL}assets/deposits.png`, size);
  }

  create(): void {
    const { width, height } = this.scale;
    this.#sprites = Array.from({ length: COUNT }, () =>
      this.add
        .image(Math.random() * width, Math.random() * height, 'benchmark', 0)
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
