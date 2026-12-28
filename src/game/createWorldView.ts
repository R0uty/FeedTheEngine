import Phaser from 'phaser';
import { COLORS } from './colors';
import { WorldScene, type WorldSceneOptions } from './WorldScene';

export function createWorldView(options: WorldSceneOptions): Phaser.Game {
  return new Phaser.Game({
    // Phaser's Canvas renderer is deprecated and cannot draw the terrain layer.
    type: Phaser.WEBGL,
    parent: options.element,
    backgroundColor: COLORS.iron,
    // The sprites are drawn for a zoom of 1x. Smaller sizes prevent flicker when zoomed out.
    render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
    scale: { mode: Phaser.Scale.RESIZE },
    audio: { noAudio: true },
    // WorldInput handles these.
    input: { mouse: false, touch: false, keyboard: false, gamepad: false },
    banner: false,
    scene: new WorldScene(options),
  });
}
