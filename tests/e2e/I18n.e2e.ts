import { expect, test } from '@playwright/test';

test.describe('I18n', () => {
  test('should serve both locales', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page.goto('/fr');

    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });
});
