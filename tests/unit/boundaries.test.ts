import { ESLint } from 'eslint';
import { describe, expect, test } from 'vitest';

const eslint = new ESLint();

async function violations(filePath: string, code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath });
  // Code that cannot be read breaks no rule.
  if (result?.fatalErrorCount) throw new Error(`Cannot read ${code}`);
  return (result?.messages ?? [])
    .map((message) => message.ruleId)
    .filter((rule) => rule?.startsWith('no-restricted'));
}

const core = ['src/simulation', 'src/world', 'src/data'];

describe.each(core)('%s', (layer) => {
  test.each([
    `import { Batch } from '../game/render/batch'; Batch;`,
    `import type { Frame } from '../game/render/atlas'; export type F = Frame;`,
    `import { useState } from 'react'; useState;`,
    `import { createRoot } from 'react-dom/client'; createRoot;`,
    `import { create } from 'zustand'; create;`,
    `import { Hud } from '../ui/Hud'; Hud;`,
    `import { GameLoop } from '../app/gameLoop'; GameLoop;`,
    `export const load = () => import('../game/render/batch');`,
    // Other ways to write the same path.
    `import { Batch } from './../game/render/batch'; Batch;`,
    `import { Batch } from '../shared/../game/render/batch'; Batch;`,
    `export const x = Math.random();`,
    `export const x = Date.now();`,
    `export const x = performance.now();`,
    `export const x = document.title;`,
    `export const x = globalThis.document;`,
  ])('rejects %s', async (code) => {
    expect(await violations(`${layer}/example.ts`, code)).not.toEqual([]);
  });

  test('allows shared code', async () => {
    const code = `import type { HudModel } from '../shared/hud'; export type H = HudModel;`;
    expect(await violations(`${layer}/example.ts`, code)).toEqual([]);
  });
});

test.each([
  ['src/ui/example.ts', '../game/createWorldView'],
  ['src/ui/example.ts', '../app/gameLoop'],
  ['src/ui/example.ts', '../game/render/batch'],
  ['src/game/example.ts', '../ui/hudStore'],
  ['src/game/example.ts', 'react'],
  ['src/data/example.ts', '../simulation/simulation'],
  ['src/world/example.ts', '../simulation/simulation'],
  ['src/shared/example.ts', '../simulation/simulation'],
  ['src/saves/example.ts', '../game/render/batch'],
  ['src/shared/example.ts', '../game/render/batch'],
  ['src/saves/example.ts', '../ui/hudStore'],
])('%s may not import %s', async (file, source) => {
  expect(await violations(file, `import * as x from '${source}'; x;`)).not.toEqual([]);
});

test.each(['shared', 'data', 'world', 'simulation', 'saves', 'game', 'game/render', 'ui'])(
  'src/%s may not name a type of another layer without an import',
  async (layer) => {
    const up = layer === 'game/render' ? '../..' : '..';
    const code = `export type S = import('${up}/simulation/simulation').Simulation;`;
    expect(await violations(`src/${layer}/example.ts`, code)).not.toEqual([]);
  },
);

test.each([
  ['src/ui', `import('../game/render/batch')`],
  ['src/ui', `import('../simulation/simulation')`],
  ['src/game', `import('../ui/Hud')`],
  ['src/game', `import('../simulation/simulation')`],
  ['src/saves', `import('../simulation/simulation')`],
  ['src/shared', `import('../simulation/simulation')`],
  ['src/shared', `import('../game/render/batch')`],
  ['src/shared', `import('react')`],
])('%s may not load with %s', async (layer, load) => {
  expect(await violations(`${layer}/example.ts`, `export const load = () => ${load};`)).toEqual([
    'no-restricted-syntax',
  ]);
});

test.each(['react', '../game/render/batch', '../ui/Hud', '../app/gameLoop'])(
  'src/shared may not import %s',
  async (source) => {
    const code = `import * as x from '${source}'; x;`;
    expect(await violations('src/shared/example.ts', code)).not.toEqual([]);
  },
);

describe('src/game/render', () => {
  const inRender = (code: string) => violations('src/game/render/example.ts', code);

  test.each([
    `import { BUILDINGS } from '../../data/buildings'; BUILDINGS;`,
    `import { footprint } from '../../world/placement'; footprint;`,
    `import { Simulation } from '../../simulation/simulation'; Simulation;`,
    `import type { BuildingType } from '../../data/buildings'; export type B = BuildingType;`,
    `import type { WorldMap } from '../../world/generateWorld'; export type W = WorldMap;`,
    `import type { Building } from '../../simulation/simulation'; export type B = Building;`,
    `export * from '../../world/noise';`,
    `export const load = () => import('../../data/buildings');`,
    // Through the rest of src/game it would know all of them.
    `import type { WorldSource } from '../worldSource'; export type W = WorldSource;`,
    `import type { WorldSource } from './../worldSource'; export type W = WorldSource;`,
    `import { noise } from '../../shared/../world/noise'; noise;`,
    `import { serializeSave } from '../../saves/saveGame'; serializeSave;`,
    `import { Hud } from '../../ui/Hud'; Hud;`,
    `import { GameLoop } from '../../app/gameLoop'; GameLoop;`,
    `import { useState } from 'react'; useState;`,
    `import { openDB } from 'idb'; openDB;`,
  ])('rejects %s', async (code) => {
    expect(await inRender(code)).not.toEqual([]);
  });

  test.each([
    `import { TILE_SIZE } from '../../shared/grid'; TILE_SIZE;`,
    `import { Batch } from './batch'; Batch;`,
    `import { z } from 'zod'; z;`,
  ])('allows %s', async (code) => {
    expect(await inRender(code)).toEqual([]);
  });

  test('may be used by the rest of src/game', async () => {
    const code = `import { Batch } from './render/batch'; Batch;`;
    expect(await violations('src/game/example.ts', code)).toEqual([]);
  });
});

describe.each(['src/ui', 'src/game', 'src/saves'])('%s', (layer) => {
  test.each([
    '../simulation/simulation',
    './../simulation/simulation',
    '../shared/../simulation/simulation',
  ])('may not use %s at runtime', async (source) => {
    const code = `import { Simulation } from '${source}'; new Simulation().tick();`;
    expect(await violations(`${layer}/example.ts`, code)).not.toEqual([]);
  });

  test.each([
    `export { Simulation } from '../simulation/simulation';`,
    `export { Simulation as default } from '../simulation/simulation';`,
    `export * from '../simulation/simulation';`,
    `export * as all from '../simulation/simulation';`,
  ])('may not hand on the simulation: %s', async (code) => {
    expect(await violations(`${layer}/example.ts`, code)).not.toEqual([]);
  });

  test.each([
    `import type { Command } from '../simulation/simulation'; export type C = Command;`,
    `export type { Command } from '../simulation/simulation';`,
    `export type * from '../simulation/simulation';`,
    `export { ENGINE_STAGES } from '../data/engine';`,
    `export * from '../shared/grid';`,
    `const x = 1; export { x };`,
  ])('allows %s', async (code) => {
    expect(await violations(`${layer}/example.ts`, code)).toEqual([]);
  });
});
