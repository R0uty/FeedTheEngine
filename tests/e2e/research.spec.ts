import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import type { EditableState } from '../unit/factory';
import { dragWorld, openGame, START, TILE, VIEW } from './helpers';
import { prepare, stage4 } from './savedGame';

/** A journey whose Lab stands at 163, 103 and works on Sharper Drills. */
const V11 = readFileSync('tests/fixtures/save-v11.json', 'utf8');
/** Of its Lab. */
const LAB = { x: 164, y: 104 };

function edited(edit: (state: EditableState) => void): string {
  const state = structuredClone(parseSave(V11).state) as EditableState;
  edit(state);
  return serializeSave(state, 0);
}

test('a technology is chosen with the mouse, found out by a Lab, and changes the game', async ({
  context,
}) => {
  const text = edited((state) => {
    // Two sets before the end, which the Lab has the records for.
    state.research = { chosen: null, done: { storage: 28 }, credit: 0 };
    for (const b of state.planets.home.buildings)
      if (b.type === 'research_lab') Object.assign(b, { input: { field_record: 2 }, work: null });
  });
  await prepare(context, [stage4(100, 'auto-1', text)]);
  const page = await context.newPage();
  const problems = await openGame(page);
  const storage = page.locator('footer').getByRole('button', { name: /Storage/ });
  await expect(storage).toHaveAttribute('title', /Opens with the technology Storage/);

  const size = TILE * START.zoom;
  await dragWorld(page, (START.x - LAB.x) * size, (START.y - LAB.y) * size);
  await page.mouse.click(VIEW.width / 2 + size / 2, VIEW.height / 2 + size / 2);
  const panel = page.getByRole('complementary', { name: 'Selected building' });
  const status = page.getByTestId('building-status');
  await expect(panel).toContainText('Research Lab');
  await expect(status).toHaveText('Stopped: choose a technology under Research at the top');

  await page.getByRole('button', { name: 'Research', exact: true }).click();
  const tree = page.getByRole('region', { name: 'Research' });
  await expect(tree.getByTestId('research-now')).toContainText('Nothing is chosen');
  await tree.getByRole('button', { name: /^Wider Gate/ }).click();
  await expect(tree.getByTestId('technology-state')).toHaveText('After Storage');
  await expect(tree.getByRole('button', { name: 'Research Wider Gate' })).toBeDisabled();
  await tree.getByRole('button', { name: /^Storage/ }).click();
  await expect(tree.getByTestId('technology-state')).toHaveText('Begun: 28 / 30');
  await tree.getByRole('button', { name: 'Research Storage' }).click();
  await expect(tree.getByTestId('research-now')).toContainText('work on Storage');
  // The game goes on behind it, but its tools do not listen.
  await page.keyboard.press('2');
  await tree.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('footer [aria-pressed=true]')).toHaveCount(0);
  await expect(status).toHaveText('Working');

  await page.getByRole('button', { name: '4x' }).click();
  await expect(storage).not.toHaveAttribute('title', /Opens with/, { timeout: 30_000 });
  await expect(status).toHaveText('Stopped: choose a technology under Research at the top');
  await storage.click();
  await expect(page.getByRole('status')).not.toContainText('Opens with');
  expect(problems).toEqual([]);
});
