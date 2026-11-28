import { test, expect } from '@playwright/test';

test('user can open login page and navigate to workspace creation', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Open your workspace')).toBeVisible();
  const createLink = page.getByRole('link', { name: /create (a|first) workspace/i });
  await expect(createLink).toBeVisible();
  await createLink.click();
  await expect(page).toHaveURL(/\/(register|setup)/);
  await expect(page.getByRole('button', { name: /create workspace/i })).toBeVisible();
});
