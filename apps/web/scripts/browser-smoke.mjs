import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const baseURL = process.env.WEB_SMOKE_URL || 'http://localhost:3107';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  chromiumSandbox: true,
});
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(baseURL);
  await page.getByRole('heading', { name: /Kiến thức mở/ }).waitFor();
  // With an unavailable API this must settle on a real error, not display invented courses.
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Tìm khóa học' }).fill('lập trình');
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await page.screenshot({
    path: fileURLToPath(new URL('../smoke-desktop.png', import.meta.url)),
    fullPage: true,
  });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    'Desktop overflows horizontally',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseURL}/login?returnTo=https%3A%2F%2Fevil.example`);
  await page.getByLabel('Email', { exact: true }).fill('invalid-email');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('secret');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: /email hợp lệ/ })
    .waitFor();
  assert.equal(new URL(page.url()).origin, new URL(baseURL).origin);
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    'Mobile login overflows horizontally',
  );
  await page.screenshot({
    path: fileURLToPath(new URL('../smoke-mobile.png', import.meta.url)),
    fullPage: true,
  });
  await page.goto(`${baseURL}/dashboard/courses/new`);
  // An actual session is required: neither a 401 nor a backend outage may show the creation form.
  await page.waitForFunction(
    () => location.pathname === '/login' || !!document.querySelector('[role="alert"]'),
  );
  assert.equal(await page.getByRole('button', { name: 'Tạo bản nháp', exact: true }).count(), 0);
  assert.deepEqual(errors, [], 'Unexpected browser runtime errors');
  console.log(
    'PASS actual Next app: desktop catalog/search; mobile auth validation; safe-origin URL; protected creation boundary; no horizontal overflow; no page errors.',
  );
  console.log(
    'API unavailability is not an end-to-end success. No fake responses or data were injected.',
  );
} finally {
  await browser.close();
}
