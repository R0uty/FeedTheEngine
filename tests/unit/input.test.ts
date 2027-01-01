import { afterEach, expect, test, vi } from 'vitest';
import { WorldCamera } from '../../src/game/camera';
import { WorldInput } from '../../src/game/input';
import type { Tools } from '../../src/game/tools';

afterEach(() => vi.unstubAllGlobals());

test('once it is ended, no key and no button reaches the game', () => {
  const page = new EventTarget();
  const element = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', { documentElement: new EventTarget(), activeElement: null });
  // Nothing here is any of these.
  for (const name of ['Node', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement'])
    vi.stubGlobal(name, Map);
  Object.assign(element, { getBoundingClientRect: () => ({ left: 0, top: 0 }) });

  const told: string[] = [];
  const tell = (what: string) => () => void told.push(what);
  const tools = {
    chooseBuilding: (building: string) => told.push(building),
    ...{ press: tell('press'), release: tell('release'), abortDrag: tell('abort') },
  };
  const closing = new AbortController();
  new WorldInput(
    element as unknown as HTMLElement,
    new WorldCamera(8192, { x: 0, y: 0, zoom: 1 }, false),
    tools as unknown as Tools,
    tell('pause'),
    tell('pointer'),
    () => 1,
    tell('planet'),
    tell('home'),
    closing.signal,
  );
  const use = () => {
    for (const code of ['Space', 'Digit1', 'KeyM'])
      page.dispatchEvent(Object.assign(new Event('keydown'), { code }));
    const mouse = { button: 0, buttons: 1, detail: 1, clientX: 5, clientY: 5 };
    element.dispatchEvent(Object.assign(new Event('mousedown'), mouse));
    for (const type of ['mousemove', 'mouseup', 'blur'])
      page.dispatchEvent(Object.assign(new Event(type), mouse));
  };
  use();
  expect(new Set(told)).toEqual(
    new Set(['pause', 'conveyor', 'planet', 'press', 'pointer', 'release', 'abort']),
  );
  closing.abort();
  told.length = 0;
  use();
  expect(told).toEqual([]);
});
