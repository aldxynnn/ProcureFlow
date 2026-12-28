import { test, expect } from '@playwright/test';

test('Indonesian sign-in and registration support going back and retain each step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('.pf-start button').first().waitFor();
  await page.getByRole('button', { name: 'Bahasa Indonesia' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  await page.getByRole('link', { name: 'Masuk', exact: true }).click();
  await page.getByRole('link', { name: 'Kembali ke beranda' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/register');
  await page.getByRole('link', { name: 'Kembali ke login' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('link', { name: /Buat ruang kerja/ }).click();
  await expect(page.locator('h1')).toContainText('Buat ruang kerja');
  const submit = page.locator('form button[type=submit]');
  await submit.click();
  await expect(page.getByText(/Masukkan minimal 2 karakter/)).toBeVisible();
  await page.getByLabel(/Nama organisasi/).fill('PT Awan Nusantara');
  await expect(page.getByLabel(/ID ruang kerja/)).toHaveValue(
    'pt-awan-nusantara',
  );
  await page.getByLabel(/ID ruang kerja/).fill('awan-qa');
  await submit.click();
  await page.getByLabel(/Nama lengkap/).fill('Nina Sari');
  await page.getByLabel(/Email kerja/).fill('nina@example.org');
  await page.getByLabel('Kata sandi', { exact: true }).fill('test-only-12345');
  await submit.click();
  await page.getByLabel('Nama departemen').fill('Tim Operasional');
  await expect(page.getByLabel('Kode departemen')).toHaveValue('TO');
  await page.getByRole('checkbox').check();
  await page.goBack();
  await expect(page.getByLabel('Kata sandi', { exact: true })).toHaveValue(
    'test-only-12345',
  );
  await page.getByRole('button', { name: 'Kembali', exact: true }).click();
  await expect(page.getByLabel(/ID ruang kerja/)).toHaveValue('awan-qa');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByLabel('Organization name')).toHaveValue(
    'PT Awan Nusantara',
  );
  await submit.click();
  await expect(page.getByLabel('Work email')).toHaveValue('nina@example.org');
  await submit.click();
  await expect(page.getByLabel('Department code')).toHaveValue('TO');
  await expect(page.getByRole('checkbox')).toBeChecked();
  await expect(submit).toHaveText('Create workspace');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  let registered = false;
  await page.route('**/api/auth/register', async (route) => {
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({
      organizationName: 'PT Awan Nusantara',
      organizationSlug: 'awan-qa',
      adminName: 'Nina Sari',
      adminEmail: 'nina@example.org',
      departmentCode: 'TO',
      departmentName: 'Tim Operasional',
      includeSampleData: true,
    });
    registered = true;
    await route.fulfill({
      status: 409,
      json: {
        message:
          'Organization slug is already in use. Please choose another slug.',
      },
    });
  });
  await page.getByRole('button', { name: 'Bahasa Indonesia' }).click();
  await submit.click();
  await expect(page.locator('form').getByRole('alert')).toHaveText(
    /ID ruang kerja sudah digunakan/,
  );
  expect(registered).toBe(true);
  await expect(page.getByLabel(/ID ruang kerja/)).toHaveValue('awan-qa');
});

test('Indonesian workspace navigation, search and audit stay localized on reload', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Bahasa Indonesia' }).click();
  await page.getByRole('button', { name: 'Coba demo' }).click();
  await expect(
    page.getByRole('heading', { name: 'Ringkasan pengadaan' }),
  ).toBeVisible({ timeout: 45000 });
  await page.getByRole('button', { name: /Cari cepat/ }).click();
  await page
    .getByRole('textbox', { name: 'Cari modul ruang kerja' })
    .fill('anggaran');
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Anggaran', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  const nav = page.getByRole('navigation', { name: 'Navigasi utama' });
  await nav.getByRole('link', { name: 'Audit pencocokan' }).click();
  await expect(page.getByText('Ringkasan audit')).toBeVisible();
  await expect(
    page.getByText(/dibandingkan dengan pesanan/).first(),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Buat draf email sanggahan/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(
    page.getByRole('heading', { name: '3-Way Match Audit' }),
  ).toBeVisible();
  await expect(page.getByText('Audit summary')).toBeVisible();
});
