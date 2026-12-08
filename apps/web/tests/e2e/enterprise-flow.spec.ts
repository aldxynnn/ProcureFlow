import { test, expect } from '@playwright/test';

test.describe('ProcureFlow Enterprise Demo & AI 3-Way Match Audit E2E', () => {
  test('One-Click Demo Mode, Role Switcher, Core Navigation, AI 3-Way Match Audit, and Responsive Layout (0 console/page/5xx errors)', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('response', (res) => {
      const status = res.status();
      const url = res.url();
      // Initial unauthenticated /api/auth/refresh on cold load returns 401 expectedly
      if (status === 401 && url.includes('/api/auth/refresh')) {
        return;
      }
      if (status >= 400 && url.includes('/api/')) {
        serverErrors.push(`${status} ${res.request().method()} ${url}`);
      }
    });

    // Desktop 1440x900 verification
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await expect(page.getByText('Open your workspace')).toBeVisible();
    const demoBtn = page.getByRole('button', {
      name: /try live demo \(one-click\)/i,
    });
    await expect(demoBtn).toBeVisible();

    // Launch One-Click Demo Mode
    await demoBtn.click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 25_000 });
    await expect(
      page.getByRole('region', { name: /live demo mode controls/i }),
    ).toBeVisible();

    // Verify no horizontal overflow on desktop 1440x900
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(desktopOverflow).toBe(false);

    // Navigate across core enterprise modules
    await page.getByRole('link', { name: 'Purchase orders' }).click();
    await expect(page).toHaveURL(/\/orders/);
    await expect(
      page.getByRole('heading', { name: 'Purchase orders' }),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Vendors' }).click();
    await expect(page).toHaveURL(/\/vendors/);
    await expect(
      page.getByText('Nusantara Cloud Systems').first(),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Invoices' }).click();
    await expect(page).toHaveURL(/\/invoices/);
    await expect(
      page.getByRole('heading', { name: 'Invoices' }),
    ).toBeVisible();

    // Navigate to AI 3-Way Match & Anomaly Audit workspace
    await page
      .getByRole('link', { name: '3-Way Match Audit', exact: true })
      .click();
    await expect(page).toHaveURL(/\/three-way-match/);
    await expect(
      page.getByRole('heading', { name: 'AI 3-Way Match & Anomaly Audit' }),
    ).toBeVisible();
    await expect(page.getByText('Total audited spend')).toBeVisible();
    await expect(page.getByText('Prevented overbilling')).toBeVisible();

    // Trigger batch AI 3-Way Match Audit
    const runAuditBtn = page.getByRole('button', { name: 'Run AI Audit' });
    await expect(runAuditBtn).toBeVisible();
    await runAuditBtn.click();
    await expect(
      page.getByText(/AI 3-Way Match Audit completed/i),
    ).toBeVisible({ timeout: 20_000 });

    // Verify Export CSV triggers a real file download
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^procureflow-3way-match-audit-.*\.csv$/,
    );

    // Execute Finance Control Action: Flag & Generate Dispute Note on high-risk invoice
    const disputeBtn = page.getByRole('button', {
      name: /Flag & Generate Dispute Note/i,
    });
    await expect(disputeBtn).toBeVisible();
    await disputeBtn.click();
    await expect(
      page.getByText(/Draft vendor dispute notice/i),
    ).toBeVisible({ timeout: 15_000 });

    // Test Role Switcher -> Procurement (read-only finance decisions)
    const demoBar = page.getByRole('region', {
      name: /live demo mode controls/i,
    });
    await demoBar.getByRole('button', { name: 'Procurement' }).click();
    await expect(
      page.getByText(/restricted to Finance and Administrator roles/i),
    ).toBeVisible({ timeout: 15_000 });

    // Test Role Switcher -> Requester (auto-redirects out of restricted /three-way-match to /dashboard)
    await demoBar.getByRole('button', { name: 'Requester' }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
    await expect(
      page.getByRole('heading', { name: 'My procurement requests' }),
    ).toBeVisible();

    // Switch back to Finance Approver & Reset Demo Data
    await demoBar.getByRole('button', { name: 'Finance Approver' }).click();
    await expect(
      page.getByRole('heading', { name: 'Finance workspace' }),
    ).toBeVisible({ timeout: 15_000 });

    await demoBar.getByRole('button', { name: 'Reset Demo Data' }).click();
    await expect(
      page.getByText(/Demo workspace reset to clean baseline data/i),
    ).toBeVisible({ timeout: 20_000 });

    // Mobile 390x844 responsive check with zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/three-way-match');
    await expect(
      page.getByRole('heading', { name: 'AI 3-Way Match & Anomaly Audit' }),
    ).toBeVisible();

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(mobileOverflow).toBe(false);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
