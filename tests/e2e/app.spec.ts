import { expect, test } from '@playwright/test';

test('the simulation ticks, pauses and resumes', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));

  await page.goto('/');
  await expect(page.locator('#world canvas')).toBeVisible();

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
