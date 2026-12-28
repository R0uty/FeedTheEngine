import Phaser from 'phaser';
import { COLORS } from './textures';
import { WorldScene, type WorldSceneOptions } from './WorldScene';

export function createWorldView(options: WorldSceneOptions): Phaser.Game {
  return new Phaser.Game({
    // Phaser's Canvas renderer is deprecated and cannot draw the terrain layer.
    type: Phaser.WEBGL,
    parent: options.element,
    backgroundColor: COLORS.iron,
    scale: { mode: Phaser.Scale.RESIZE },
    audio: { noAudio: true },
    // WorldInput handles these.
    input: { mouse: false, touch: false, keyboard: false, gamepad: false },
    banner: false,
    scene: new WorldScene(options),
  });
}
