import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readAtlas } from '../../src/game/render/atlas';

const sprites = JSON.parse(readFileSync('public/assets/sprites.json', 'utf8')) as {
  textures: { image: string; frames: { filename: string; frame: object }[] }[];
};

const picture = (filename: string, change: object = {}) => ({
  filename,
  frame: { x: 8, y: 8, w: 64, h: 64 },
  rotated: false,
  trimmed: false,
  ...change,
});
const sheet = (image: string, ...frames: object[]) => ({
  image,
  size: { w: 256, h: 256 },
  frames,
});

describe('readAtlas', () => {
  it('reads every frame of the sprite sheets, each with its sheet', () => {
    const atlas = readAtlas(sprites);
    expect(atlas.images).toEqual(sprites.textures.map((texture) => texture.image));
    let count = 0;
    sprites.textures.forEach((texture, index) => {
      for (const { filename, frame } of texture.frames) {
        expect(atlas.frames.get(filename)).toEqual({ sheet: index, ...frame });
        count += 1;
      }
    });
    expect(atlas.frames.size).toBe(count);
  });

  // Otherwise the pictures below might be refused for another reason.
  it('reads a sheet that is as it should be', () => {
    expect(readAtlas({ textures: [sheet('a.png', picture('a'))] }).frames.size).toBe(1);
  });

  it.each([
    ['no atlas at all', null],
    ['no sheets', { textures: [] }],
    ['a frame without a size', { textures: [sheet('a.png', { filename: 'a' })] }],
    [
      'a frame beyond its sheet',
      { textures: [sheet('a.png', picture('a', { frame: { x: 200, y: 8, w: 64, h: 64 } }))] },
    ],
    [
      'a name used twice',
      { textures: [sheet('a.png', picture('a')), sheet('b.png', picture('a'))] },
    ],
    ['a trimmed picture', { textures: [sheet('a.png', picture('a', { trimmed: true }))] }],
    ['a turned picture', { textures: [sheet('a.png', picture('a', { rotated: true }))] }],
  ])('refuses %s', (_, json) => {
    expect(() => readAtlas(json)).toThrow();
  });
});
