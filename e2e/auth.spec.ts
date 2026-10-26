import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('registration, draft management, logout and login use the real API', async ({
  page,
  browser,
}) => {
  const email = `${randomUUID()}@example.test`;
  const password = 'test-password-123';
  await page.goto('/register');
  await page.getByLabel('Tên hiển thị').fill('Người chia sẻ');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard/courses/new');
  const title = `Khóa học ${randomUUID()}`;
  await page.getByLabel('Tên khóa học').fill(title);
  await page.getByLabel('Mô tả', { exact: true }).fill('Khóa học miễn phí, đang soạn.');
  await page.getByRole('button', { name: 'Tạo bản nháp', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/courses\/[a-f0-9-]+$/);
  await expect(page.getByRole('heading', { name: 'Không gian biên soạn' })).toBeVisible();
  const id = page.url().split('/').pop()!;
  const updatedTitle = `${title} — đã sửa`;
  await page.getByLabel('Tên khóa học').fill(updatedTitle);
  await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Đã lưu thông tin');
  await page.reload();
  await expect(page.getByLabel('Tên khóa học')).toHaveValue(updatedTitle);
  const cookie = (await page.context().cookies()).find((item) => item.name === 'access_token');
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe('Lax');
  await page.getByRole('button', { name: 'Xuất bản', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'ít nhất một video' })).toBeVisible();
  const guest = await browser.newContext();
  expect((await guest.request.get(new URL(`/api/courses/${id}`, page.url()).href)).status()).toBe(
    404,
  );
  await guest.close();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?returnTo=/);
  await expect(page.getByLabel('Tên khóa học')).toHaveCount(0);
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText(updatedTitle, { exact: true })).toBeVisible();
  const me = await page.request.get('/api/auth/me');
  expect((await me.json()).email).toBe(email);
});
