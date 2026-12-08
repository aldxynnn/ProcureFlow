import { test, expect } from '@playwright/test';

test('user can open login page and navigate to workspace creation without desktop scroll', async ({
  page,
}) => {
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByText('Open your workspace')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /try live demo \(one-click\)/i }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /^sign in$/i }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /create (a|first) workspace/i }),
    ).toBeVisible();

    const fit = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      fit.scrollHeight,
      `Login vertical overflow at ${viewport.width}x${viewport.height}`,
    ).toBeLessThanOrEqual(fit.innerHeight);
    expect(
      fit.scrollWidth,
      `Login horizontal overflow at ${viewport.width}x${viewport.height}`,
    ).toBeLessThanOrEqual(fit.innerWidth);
  }

  // Confirm optional workspace slug toggle works and remains single-viewport on 1280x720
  await page.setViewportSize({ width: 1280, height: 720 });
  const slugToggle = page.getByRole('button', {
    name: /workspace slug/i,
  });
  await slugToggle.click();
  await expect(
    page.getByLabel(/workspace slug \(optional\)/i),
  ).toBeVisible();
  const expandedFit = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(expandedFit.scrollHeight).toBeLessThanOrEqual(expandedFit.innerHeight);

  const createLink = page.getByRole('link', {
    name: /create (a|first) workspace/i,
  });
  await createLink.click();
  await expect(page).toHaveURL(/\/(register|setup)/);
  await expect(
    page.getByRole('button', { name: /create workspace/i }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /^sign in$/i })).toBeVisible();

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    const fit = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      fit.scrollHeight,
      `Register vertical overflow at ${viewport.width}x${viewport.height}`,
    ).toBeLessThanOrEqual(fit.innerHeight);
    expect(
      fit.scrollWidth,
      `Register horizontal overflow at ${viewport.width}x${viewport.height}`,
    ).toBeLessThanOrEqual(fit.innerWidth);
  }
});
