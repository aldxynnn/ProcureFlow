import { test, expect } from '@playwright/test';

test('Mobile tour opens the matching live invoice and allows a hold to be cancelled', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Bahasa Indonesia' }).click();
  await expect(
    page.getByRole('heading', { name: /Pengadaan terpadu/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  for (const name of [
    'How it works',
    'See receipt',
    'See invoice',
    'Review invoice',
  ]) {
    await page.getByRole('button', { name }).click();
  }
  const review = page.getByRole('region', { name: 'Invoice review' });
  await expect(review.getByText('Vanguard Cybernetics')).toBeVisible({
    timeout: 45000,
  });
  await expect(review.getByText(/Only 12 of 20/)).toBeVisible();
  await review.getByRole('button', { name: 'See calculation' }).click();
  await expect(review.getByText(/Expected payable/)).toBeVisible();
  await review.getByRole('button', { name: 'Hold invoice' }).click();
  await expect(
    review.getByRole('button', { name: 'Confirm hold' }),
  ).toBeVisible();
  await review.getByRole('button', { name: 'Cancel' }).click();
  await review.getByRole('button', { name: 'All invoices' }).click();
  await review.getByRole('button', { name: /Matched/ }).click();
  await expect(review.getByText('Nusantara Cloud Systems')).toBeVisible();
  await page.reload();
  await expect(review).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
