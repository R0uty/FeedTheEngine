/** Placeholder until Milestone 5: a low, rising rumble, higher with every completed stage. */
export function playStageComplete(stage: number): void {
  const pitch = 1 + (stage - 1) * 0.25;
  const context = new AudioContext();
  const end = context.currentTime + 3;
  const volume = context.createGain();
  volume.gain.setValueAtTime(0.0001, context.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.25, context.currentTime + 1.2);
  volume.gain.exponentialRampToValueAtTime(0.0001, end);
  volume.connect(context.destination);
  for (const [from, to] of [
    [38, 74],
    [57, 110],
  ] as const) {
    const tone = context.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.setValueAtTime(from * pitch, context.currentTime);
    tone.frequency.exponentialRampToValueAtTime(to * pitch, end);
    tone.connect(volume);
    tone.start();
    tone.stop(end);
  }
  // Silent by now. Frees the audio device.
  setTimeout(() => void context.close(), 3500);
}
