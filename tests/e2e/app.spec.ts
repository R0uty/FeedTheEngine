import { expect, test } from '@playwright/test';
import { openMenu, startPlanet } from './helpers';

test('the simulation ticks, pauses and resumes', async ({ page }) => {
  const problems = await openMenu(page);
  await startPlanet(page);

  const tick = page.getByTestId('tick');
  const readTick = async () => Number(await tick.textContent());
  await expect.poll(readTick).toBeGreaterThan(5);

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  const pausedAt = await readTick();
  await page.waitForTimeout(600);
  expect(await readTick()).toBe(pausedAt);

  await page.getByRole('button', { name: 'Resume' }).click();
  await expect.poll(readTick).toBeGreaterThan(pausedAt);

  expect(problems).toEqual([]);
});
