import { expect, it } from 'vitest';
import type { Frame } from '../../src/game/render/atlas';
import { Batch } from '../../src/game/render/batch';
import { Context } from '../../src/game/render/context';
import { LightPass } from '../../src/game/render/lightPass';
import type { Projection } from '../../src/game/render/projection';
import { Shapes } from '../../src/game/render/shapes';

// Node has no WebGL. This stands in for it: it draws nothing, but writes down what it is asked.

function pretend() {
  const calls: { name: string; args: unknown[] }[] = [];
  const gl = new Proxy(
    {},
    {
      get: (_, name: string) =>
        // Constants are written in capitals.
        name === name.toUpperCase()
          ? name
          : (...args: unknown[]) => {
              calls.push({ name, args });
              return name === 'getParameter' ? [0, 0, 800, 600] : { name };
            },
    },
  );
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
  return {
    context: new Context(canvas),
    argsOf: (name: string) => calls.filter((call) => call.name === name).map(({ args }) => args),
    count: (name: string) => calls.filter((call) => call.name === name).length,
    /** How many pictures or shapes each call drew. */
    drawn: () =>
      calls.filter(({ name }) => name === 'drawArraysInstanced').map(({ args }) => args[3]),
  };
}

const projection: Projection = { left: 0, top: 0, zoom: 1, width: 800, height: 600, ratio: 1 };
const frames = new Map<string, Frame>([['glow', { sheet: 0, x: 0, y: 0, w: 128, h: 128 }]]);
const sheets = [{ texture: {}, width: 2048, height: 2048 }];

it('compiles the same program only once', () => {
  const { context, count } = pretend();
  new Shapes(context);
  new Shapes(context);
  expect(count('createProgram')).toBe(1);
  new Batch(context, frames, sheets);
  new Batch(context, frames, sheets);
  expect(count('createProgram')).toBe(2);
});

it('a batch that is cleared draws nothing of what it had', () => {
  const { context, drawn } = pretend();
  const batch = new Batch(context, frames, sheets);
  batch.add('glow', 1, 2);
  batch.add('glow', 3, 4);
  batch.clear();
  batch.draw(projection);
  expect(drawn()).toEqual([]);
  batch.add('glow', 5, 6);
  batch.draw(projection);
  expect(drawn()).toEqual([1]);
});

it('light of a frame that was never finished does not shine in the next', () => {
  const { context, drawn } = pretend();
  const light = new LightPass(context, frames, sheets);
  light.begin(projection, 0);
  for (let i = 0; i < 3; i++) light.add(i, 0, 10, 0xffffff, 1);
  light.begin(projection, 0);
  light.add(0, 0, 10, 0xffffff, 1);
  light.end();
  expect(drawn()).toEqual([1]);
});

it('multiplies a picture so that its transparent parts leave the world as it is', () => {
  const { context, argsOf, drawn } = pretend();
  const batch = new Batch(context, frames, sheets);
  batch.add('glow', 0, 0);
  batch.add('glow', 0, 0, { blend: 'multiply' });
  batch.draw(projection);
  expect(argsOf('blendFunc')).toEqual([
    ['ONE', 'ONE_MINUS_SRC_ALPHA'],
    ['DST_COLOR', 'ONE_MINUS_SRC_ALPHA'],
  ]);
  expect(drawn()).toEqual([1, 1]);
});
