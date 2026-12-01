import { expect, test } from '@playwright/test';

// The marketing page is generated Framer output, so it asserts structure
// rather than exact copy: copy changes with every redesign.
test.describe('Sanity', () => {
  test('should render the landing page', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('body')).toBeVisible();
    await expect(page.locator('h1').first()).toBeVisible();
  });
});
