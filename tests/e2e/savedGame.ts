import type { BrowserContext, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseSave } from '../../src/saves/saveGame';
import type { SaveRecord } from '../../src/saves/saveStore';
import { openGame } from './helpers';

export const STAGE_4 = readFileSync('tests/fixtures/save-v1.json', 'utf8');
/** Every stage is complete. */
export const FINISHED = readFileSync('tests/fixtures/save-v5.json', 'utf8');
/** What was the end before there was a second planet. */
export const DOMINION = readFileSync('tests/fixtures/save-v4.json', 'utf8');
/** What was the end before there were Demon Engines. */
export const SOULSTEEL = readFileSync('tests/fixtures/save-v3.json', 'utf8');
/** What was the end before there were graves. */
export const RESONANCE = readFileSync('tests/fixtures/save-v2.json', 'utf8');
/** Large, with more in the Core than one line can show. */
export const FACTORY = readFileSync('tests/fixtures/save-v8-factory-later.json', 'utf8');

/** A page of the same site without the game, which would autosave while the test changes things. */
export async function openQuietPage(context: BrowserContext): Promise<Page> {
  await context.route('**/quiet', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Quiet</p>' }),
  );
  const page = await context.newPage();
  await page.goto('/quiet');
  return page;
}

/** Reads all saves, newest first, and stores the given ones. The game has to have run before. */
export async function database(page: Page, put: SaveRecord[] = []): Promise<SaveRecord[]> {
  return page.evaluate(
    (records) =>
      new Promise<SaveRecord[]>((resolve, reject) => {
        const opening = indexedDB.open('feed-the-engine');
        opening.onerror = () => reject(new Error('Cannot open'));
        opening.onsuccess = () => {
          const saves = opening.result.transaction('saves', 'readwrite').objectStore('saves');
          for (const record of records) saves.put(record);
          const all = saves.getAll();
          all.onsuccess = () => {
            opening.result.close();
            resolve((all.result as SaveRecord[]).sort((a, b) => b.order - a.order));
          };
        };
      }),
    put,
  );
}

export const stage4 = (order: number, key: string, text = STAGE_4): SaveRecord => {
  const { state } = parseSave(STAGE_4);
  return { key, order, savedAt: 0, tick: state.tick, stage: 4, problem: null, text };
};
export const tickOf = async (page: Page) => Number(await page.getByTestId('tick').textContent());

/** Runs the game once, so that its database exists, and closes it. */
export async function prepare(context: BrowserContext, records: SaveRecord[]): Promise<Page> {
  const game = await context.newPage();
  await openGame(game);
  await game.close();
  const quiet = await openQuietPage(context);
  await database(quiet, records);
  return quiet;
}

type Holding = Window & { isStoreHeld: boolean };
/** As on a slow disk, the storage of the game answers nobody until it is let go. */
export const holdStore = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const holding = window as unknown as Holding;
        holding.isStoreHeld = true;
        const opening = indexedDB.open('feed-the-engine');
        opening.onerror = () => reject(new Error('Cannot open'));
        opening.onsuccess = () => {
          const saves = opening.result.transaction('saves', 'readwrite').objectStore('saves');
          // A change holds up all others for as long as it has something to do.
          const goOn = () => {
            if (holding.isStoreHeld) saves.count().onsuccess = goOn;
            else opening.result.close();
            resolve();
          };
          goOn();
        };
      }),
  );
export const letStoreGo = (page: Page) =>
  page.evaluate(() => void ((window as unknown as Holding).isStoreHeld = false));
