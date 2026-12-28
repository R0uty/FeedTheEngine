import { describe, expect, test } from 'vitest';
import { GameLoop } from '../../src/app/gameLoop';
import { ViewedPlanet } from '../../src/app/viewedPlanet';
import { BARGE } from '../../src/data/barges';
import { bargeAbove } from '../../src/game/effects';
import { frameOf, isWorking, markerOf } from '../../src/game/look';
import { Tools } from '../../src/game/tools';
import type { HudModel } from '../../src/shared/hud';
import type { CommandResult } from '../../src/simulation/simulation';
import { build, editState, PLENTY, sandbox, ticks } from './factory';

const PAD = { x: 110, y: 126 };

/** A game with a fuelled pad, and the tools and the view of a player. */
function ready() {
  const start = sandbox();
  build(start, { type: 'barge_pad', ...PAD, rotation: 0 });
  const simulation = editState(start, (state) => {
    for (const building of state.planets.home.buildings)
      if (building.type === 'barge_pad') building.fuel = { refined_essence: BARGE.fuelPerTrip };
  });
  const switches: string[] = [];
  const viewed: ViewedPlanet = new ViewedPlanet(simulation, () => {
    switches.push(viewed.id);
    tools.leave();
  });
  const tools: Tools = new Tools(viewed, () => undefined);
  const click = (x: number, y: number) => {
    tools.hover({ x, y });
    tools.press();
    tools.release();
    simulation.applyCommands();
  };
  return { simulation, viewed, tools, switches, click };
}

function landed() {
  const game = ready();
  game.click(PAD.x, PAD.y);
  game.tools.land();
  game.simulation.applyCommands();
  const core = game.simulation.planet('frozen')?.state.buildings.find((b) => b.type === 'core');
  if (core?.type !== 'core') throw new Error('Nobody has landed');
  Object.assign(core.stock, PLENTY);
  return game;
}

describe('the planet in view', () => {
  test('is home, and nothing else can be shown before the landing', () => {
    const { viewed, switches } = ready();
    viewed.showOther();
    viewed.show('frozen');
    expect(viewed.id).toBe('home');
    expect(switches).toEqual([]);
  });

  test('changes with the landing, and then with every switch', () => {
    const { viewed, switches } = landed();
    expect(viewed.id).toBe('frozen');
    expect(viewed.world.planet).toBe('frozen');
    viewed.showOther();
    expect(viewed.world.planet).toBe('home');
    // Already there.
    viewed.show('home');
    viewed.showOther();
    expect(switches).toEqual(['frozen', 'home', 'frozen']);
  });

  test('stays when the landing is refused', () => {
    const { viewed, simulation } = ready();
    const results: CommandResult[] = [];
    viewed.enqueue({ type: 'land', id: 1 }, (result) => results.push(result));
    simulation.applyCommands();
    expect(results).toMatchObject([{ ok: false }]);
    expect(viewed.id).toBe('home');
  });

  test('is where the tools build', () => {
    const { simulation, viewed, tools, click } = landed();
    const { x, y } = viewed.world.padSite ?? { x: 0, y: 0 };
    tools.chooseBuilding('conveyor');
    click(x - 3, y);
    expect(simulation.planet('frozen')?.buildingAt(x - 3, y)?.type).toBe('conveyor');
    expect(simulation.planet('home')?.buildingAt(x - 3, y)?.type).not.toBe('conveyor');
  });

  test('a switch ends a drag and clears the selection, but the tool stays in hand', () => {
    const { simulation, viewed, tools, click } = landed();
    viewed.show('home');
    click(PAD.x, PAD.y);
    expect(tools.selected?.type).toBe('barge_pad');
    tools.chooseBuilding('conveyor');
    tools.hover({ x: 100, y: 100 });
    tools.press();
    viewed.showOther();
    expect(tools.selected).toBeNull();
    expect(tools.preview).toBeNull();
    expect(tools.mode).toBe('build');
    tools.hover({ x: 104, y: 100 });
    tools.release();
    simulation.applyCommands();
    expect(viewed.buildingAt(100, 100)).toBeUndefined();
    expect(viewed.buildingAt(104, 100)).toBeUndefined();
  });

  test('decides whose stock and power the HUD shows', () => {
    const { simulation, viewed } = landed();
    const published: HudModel[] = [];
    const loop = new GameLoop(
      simulation,
      () => null,
      (hud) => published.push(hud),
      () => viewed.id,
    );
    const seen = (item: string) => published.at(-1)?.stock.find((s) => s.item === item)?.count;
    loop.publishNow();
    expect(published.at(-1)).toMatchObject({ planet: 'frozen', landed: true });
    const there = seen('steel');
    viewed.show('home');
    loop.publishNow();
    expect(published.at(-1)).toMatchObject({ planet: 'home', landed: true });
    // The landing was paid here.
    expect(there).toBe(PLENTY.steel);
    expect(seen('steel')).toBeLessThan(PLENTY.steel ?? 0);
  });

  test('shows the same barge at both ends', () => {
    const { viewed } = landed();
    const barge = () => {
      const pad = viewed.buildings.find((b) => b.type === 'barge_pad');
      return pad && viewed.bargeOf(pad);
    };
    const there = barge();
    expect(there).toMatchObject({ at: 'home' });
    viewed.show('home');
    expect(barge()).toEqual(there);
  });
});

describe('the cold in view', () => {
  test('marks machines, and stops their pictures until a Heater burns beside them', () => {
    const { simulation, viewed, click, tools } = landed();
    const site = viewed.world.startDeposits.iron_ore ?? { x: 0, y: 0 };
    tools.chooseBuilding('extractor');
    click(site.x, site.y);
    const drill = () => {
      const building = viewed.buildingAt(site.x, site.y);
      if (building?.type !== 'extractor') throw new Error('No Extractor');
      return building;
    };
    ticks(simulation, 5);
    expect(markerOf(drill(), viewed)).toBe('cold');
    expect(isWorking(drill(), viewed)).toBe(false);
    expect(frameOf(drill(), viewed, 3)).toBe('extractor-still');

    tools.chooseBuilding('heater');
    click(site.x + 3, site.y);
    const heater = viewed.buildingAt(site.x + 3, site.y);
    if (heater?.type !== 'heater') throw new Error('No Heater');
    expect(frameOf(heater, viewed, 3)).toBe('heater-still');
    Object.assign(heater, { fuel: { coal: 1 } });
    ticks(simulation, 5);
    expect(markerOf(drill(), viewed)).toBeNull();
    expect(isWorking(drill(), viewed)).toBe(true);
    expect(frameOf(heater, viewed, 3)).toMatch(/^heater-\d$/);
  });
});

describe('a barge above its pad', () => {
  const { ticks: way } = BARGE;
  const height = (at: 'home' | 'going' | 'there' | 'returning', left: number, home: boolean) =>
    bargeAbove({ at, left }, home, left)?.height ?? null;

  test('stands on the pad where it is, and on no other', () => {
    expect(height('home', 0, true)).toBe(0);
    expect(height('home', 0, false)).toBeNull();
    expect(height('there', 0, false)).toBe(0);
    expect(height('there', 0, true)).toBeNull();
  });

  test('climbs away from one pad and comes down on the other', () => {
    const climb = [way, way - 30, way - 60].map((left) => height('going', left, true) ?? 9);
    expect(climb[0]).toBe(0);
    expect(climb).toEqual(climb.toSorted((a, b) => a - b));
    expect(height('going', way / 2, true)).toBeNull();
    expect(height('going', way / 2, false)).toBeNull();
    const fall = [60, 30, 0].map((left) => height('going', left, false) ?? 9);
    expect(fall).toEqual(fall.toSorted((a, b) => b - a));
    expect(fall[2]).toBe(0);
    expect(height('returning', 0, true)).toBe(0);
    expect(height('returning', way, false)).toBe(0);
  });
});
