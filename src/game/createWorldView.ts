import Phaser from 'phaser';
import type { SimulationState } from '../simulation/simulation';

/** What the renderer may see of the simulation. */
export interface WorldSource {
  readonly state: Readonly<SimulationState>;
}

/**
 * Milestone 0 scene: one placeholder cog turned by the simulation tick, showing that rendering
 * follows the simulation. Milestone 1 replaces it with the world.
 */
class WorldScene extends Phaser.Scene {
  readonly #source: WorldSource;
  #cog!: Phaser.GameObjects.Container;

  constructor(source: WorldSource) {
    super('world');
    this.#source = source;
  }

  create(): void {
    const bronze = 0x7a5a36;
    const teeth = Array.from({ length: 8 }, (_, i) =>
      this.add.rectangle(0, 0, 176, 24, bronze).setAngle(i * 22.5),
    );
    const body = this.add.circle(0, 0, 70, bronze);
    const hole = this.add.circle(0, 0, 24, 0x1d1c1e);
    this.#cog = this.add.container(0, 0, [...teeth, body, hole]);
  }

  override update(): void {
    this.#cog.setPosition(this.scale.width / 2, this.scale.height / 2);
    this.#cog.setAngle(this.#source.state.tick % 360);
  }
}

export function createWorldView(parent: HTMLElement, source: WorldSource): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#1d1c1e',
    scale: { mode: Phaser.Scale.RESIZE },
    audio: { noAudio: true },
    banner: false,
    scene: new WorldScene(source),
  });
}
