import { LOOPS, SHOTS, synthesize, type LoopName, type ShotName } from './synth';

// Computes all sounds beside the game, since a long one takes longer than a frame.

export interface Synthesized {
  name: LoopName | ShotName;
  samples: Float32Array<ArrayBuffer>;
}

// Short ones first: the player may build at once.
for (const name of [...SHOTS, ...LOOPS]) {
  const message: Synthesized = { name, samples: Float32Array.from(synthesize(name)) };
  postMessage(message);
}
close();
