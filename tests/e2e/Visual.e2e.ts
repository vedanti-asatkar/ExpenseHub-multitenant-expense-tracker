import { expect, takeSnapshot, test } from '@chromatic-com/playwright';

test.describe('Visual testing', () => {
  test('should snapshot the landing page in both locales', async ({ page }, testInfo) => {
    await page.goto('/');

    await expect(page.locator('h1').first()).toBeVisible();

    await takeSnapshot(page, testInfo);

    await page.goto('/fr');

    await expect(page.locator('h1').first()).toBeVisible();

    await takeSnapshot(page, testInfo);
  });
});
