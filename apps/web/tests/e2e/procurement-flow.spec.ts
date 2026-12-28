import { test, expect } from '@playwright/test';

test.describe('ProcureFlow E2E: Demo Workspace, Invoice OCR, Copilot & Batch Audit Queue', () => {
  test('Full workflow: one-click demo, OCR -> 3-way match, copilot, batch queue, CSV export, RBAC roles, reset, and responsive layout', async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedApiResponses: string[] = [];
    const observedApiOrigins = new Set<string>();
    const isRemote = Boolean(
      process.env.PLAYWRIGHT_BASE_URL &&
        !/localhost|127\.0\.0\.1/i.test(process.env.PLAYWRIGHT_BASE_URL),
    );
    const aiTimeout = isRemote ? 60_000 : 25_000;
    const remoteActionTimeout = isRemote ? 45_000 : 25_000;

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
      if (url.includes('/api/')) {
        try {
          observedApiOrigins.add(new URL(url).origin);
        } catch {
          // ignore
        }
      }
      // Initial unauthenticated /api/auth/refresh on cold load returns 401 expectedly
      if (status === 401 && url.includes('/api/auth/refresh')) {
        return;
      }
      if (status >= 400 && url.includes('/api/')) {
        failedApiResponses.push(`${status} ${res.request().method()} ${url}`);
      }
    });

    // Desktop 1440x900 verification
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await expect(
      page.getByRole('heading', { name: /Procurement in sync/ }),
    ).toBeVisible();
    const demoBtn = page.getByRole('button', {
      name: /explore demo/i,
    });
    await expect(demoBtn).toBeVisible();

    // Launch One-Click Demo Mode (Admin)
    await demoBtn.click();
    await expect(page).toHaveURL(/\/dashboard/, {
      timeout: remoteActionTimeout,
    });
    const demoBar = page.getByRole('region', {
      name: /live demo mode controls/i,
    });
    await expect(demoBar).toBeVisible();

    // Verify /health/ready on the live API origin used by the frontend
    const apiOrigin =
      process.env.PLAYWRIGHT_API_URL ||
      Array.from(observedApiOrigins)[0] ||
      'http://localhost:4000';
    const readyRes = await request.get(`${apiOrigin}/health/ready`, {
      headers: { 'x-request-id': 'pw-golden-ready-check' },
    });
    expect(readyRes.status()).toBe(200);
    expect(readyRes.headers()['x-request-id']).toBe('pw-golden-ready-check');
    const readyBody = await readyRes.json();
    expect(readyBody.ready).toBe(true);
    expect(readyBody.checks.database.status).toBe('connected');
    expect(readyBody.checks.ai.defaultModel).toBe('gemini-4-hydrogen');

    // Verify no horizontal overflow on desktop 1440x900 dashboard
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
    ).toBe(false);

    // Ensure clean baseline before running OCR Save & Audit (idempotent across reruns)
    await demoBar.getByRole('button', { name: 'Demo options' }).click();
    await demoBar.getByRole('button', { name: 'Reset Demo Data' }).click();
    await expect(
      page.getByText(/Demo workspace reset to clean baseline data/i),
    ).toBeVisible({ timeout: remoteActionTimeout });

    // Navigate across core enterprise modules (no console/API errors)
    const navigation = page.getByRole('navigation', {
      name: 'Primary navigation',
    });
    await navigation.getByRole('link', { name: 'Purchase orders' }).click();
    await expect(page).toHaveURL(/\/orders/);
    await expect(
      page.getByRole('heading', { name: 'Purchase orders' }),
    ).toBeVisible();

    await navigation.getByRole('link', { name: 'Vendors' }).click();
    await expect(page).toHaveURL(/\/vendors/);
    await expect(
      page.getByText('Nusantara Cloud Systems').first(),
    ).toBeVisible();

    await navigation.getByRole('link', { name: 'Invoices' }).click();
    await expect(page).toHaveURL(/\/invoices/);
    await expect(page.getByRole('heading', { name: 'Invoices' })).toBeVisible();

    await navigation.getByRole('link', { name: 'Audit trail' }).click();
    await expect(page).toHaveURL(/\/audit/);
    await expect(
      page.getByRole('heading', { name: 'Audit trail' }),
    ).toBeVisible();

    // Admin System Health & Telemetry panel on /settings
    await page
      .getByRole('navigation', { name: 'Primary navigation' })
      .getByRole('link', { name: 'Administration' })
      .click();
    await expect(page).toHaveURL(/\/settings/);
    await expect(page.getByText(/System health & observability/i)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/gemini-4-hydrogen/i).first()).toBeVisible();

    // Navigate to AI 3-Way Match & Anomaly Audit workspace
    await page
      .getByRole('link', { name: '3-Way Match Audit', exact: true })
      .click();
    await expect(page).toHaveURL(/\/three-way-match/);
    await expect(
      page.getByRole('heading', { name: '3-Way Match Audit' }),
    ).toBeVisible();
    await expect(page.getByText('Total audited spend')).toBeVisible();
    await expect(page.getByText('Potential overbilling')).toBeVisible();

    // Sample Invoice PDF OCR -> Instant 3-Way Match Preview -> Save & Run Audit
    await page
      .getByRole('button', { name: /Upload Invoice \(AI OCR\)/i })
      .click();
    const ocrDialog = page.getByRole('dialog');
    await expect(ocrDialog).toBeVisible();
    await ocrDialog
      .getByRole('button', { name: /Test with Sample Anomaly Invoice PDF/i })
      .click();
    await expect(
      ocrDialog.getByText(/Instant 3-Way Match Risk Preview/i),
    ).toBeVisible({ timeout: aiTimeout });
    await expect(ocrDialog.getByText('QTY_EXCEEDS_GRN')).toBeVisible();
    await expect(ocrDialog.getByText('UNIT_PRICE_CRITICAL')).toBeVisible();
    await ocrDialog.getByRole('button', { name: /Save & Run Audit/i }).click();
    await expect(
      page.getByText(/Extracted invoice INV-2026-4109-OCR saved & audited/i),
    ).toBeVisible({ timeout: aiTimeout });

    // Interactive AI Audit Copilot quick prompt + Copy to Clipboard
    const copilotSection = page.getByRole('region', {
      name: /Ask Audit Copilot/i,
    });
    await expect(copilotSection).toBeVisible();
    await copilotSection
      .getByRole('button', { name: 'Draft formal vendor dispute email' })
      .click();
    await expect(
      copilotSection.getByRole('button', { name: /^Copy$/i }),
    ).toBeVisible({ timeout: aiTimeout });
    await copilotSection.getByRole('button', { name: /^Copy$/i }).click();

    // Async Batch AI Audit queue job progress + completion toast
    const runAuditBtn = page.getByRole('button', { name: 'Run AI Audit' });
    await expect(runAuditBtn).toBeVisible();
    await runAuditBtn.click();
    await expect(page.getByText(/AI 3-Way Match Audit completed/i)).toBeVisible(
      { timeout: isRemote ? 90_000 : 60_000 },
    );

    // Export CSV triggers a real download
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^procureflow-3way-match-audit-.*\.csv$/,
    );

    // Execute Finance Control Action: Flag & Generate Dispute Note
    const disputeBtn = page.getByRole('button', {
      name: /Flag & Generate Dispute Note/i,
    });
    await expect(disputeBtn).toBeVisible();
    await disputeBtn.click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm dispute' })
      .click();
    await expect(page.getByText(/Draft vendor dispute notice/i)).toBeVisible({
      timeout: 15_000,
    });

    // Check zero desktop overflow on /three-way-match
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
    ).toBe(false);

    // Test all remaining RBAC roles in Demo Bar:
    // 1. Procurement (read-only finance decisions)
    await demoBar.getByRole('button', { name: 'Demo options' }).click();
    await demoBar.getByRole('button', { name: 'Procurement' }).click();
    await expect(
      page.getByText(/restricted to Finance and Administrator roles/i),
    ).toBeVisible({ timeout: 15_000 });

    // 2. Manager (read-only on /three-way-match, approves PRs on /requests)
    await demoBar.getByRole('button', { name: 'Demo options' }).click();
    await demoBar.getByRole('button', { name: 'Manager' }).click();
    await expect(
      demoBar
        .getByRole('button', { name: 'Demo options' })
        .filter({ hasText: 'Manager' }),
    ).toBeVisible({ timeout: 15_000 });

    // 3. Requester (auto-redirects out of restricted /three-way-match to /dashboard)
    await demoBar.getByRole('button', { name: 'Demo options' }).click();
    await demoBar.getByRole('button', { name: 'Requester' }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
    await expect(
      page.getByRole('heading', { name: 'My procurement requests' }),
    ).toBeVisible();

    // 4. Finance Approver + Reset Demo Data back to clean baseline
    await demoBar.getByRole('button', { name: 'Demo options' }).click();
    await demoBar.getByRole('button', { name: 'Finance Approver' }).click();
    await expect(
      page.getByRole('heading', { name: 'Finance workspace' }),
    ).toBeVisible({ timeout: 15_000 });

    await demoBar.getByRole('button', { name: 'Demo options' }).click();
    await demoBar.getByRole('button', { name: 'Reset Demo Data' }).click();
    await expect(
      page.getByText(/Demo workspace reset to clean baseline data/i),
    ).toBeVisible({ timeout: remoteActionTimeout });

    // Mobile 390x844 responsive check with zero horizontal overflow across key routes
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/dashboard', '/orders', '/three-way-match']) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(mobileOverflow, `Horizontal overflow on ${route} at 390x844`).toBe(
        false,
      );
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedApiResponses).toEqual([]);
  });
});
