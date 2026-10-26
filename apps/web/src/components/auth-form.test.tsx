import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthForm } from './auth-form';
import { deferred, json, owner } from '@/test/fixtures';

const navigation = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => navigation }));
beforeEach(() => {
  navigation.replace.mockReset();
  navigation.refresh.mockReset();
});

async function fillLogin() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), 'linh@example.com');
  await user.type(screen.getByLabelText('Mật khẩu'), 'password-123');
  return user;
}

describe('AuthForm', () => {
  // Break caught: invalid credentials reaching the API and inaccessible form controls.
  it('labels registration controls and rejects malformed email and short password locally', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<AuthForm mode="register" />);
    expect(screen.getByLabelText('Tên hiển thị')).toBeRequired();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'not-an-email' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'short' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Tạo tài khoản' }).closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent(/email|mật khẩu/i);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('disables duplicate submission while login is pending and redirects only internally', async () => {
    const pending = deferred<Response>();
    const fetcher = vi.fn().mockReturnValue(pending.promise);
    vi.stubGlobal('fetch', fetcher);
    render(<AuthForm mode="login" returnTo="https://evil.example" />);
    const user = await fillLogin();
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(screen.getByRole('button', { name: /đang/i })).toBeDisabled();
    fireEvent.submit(screen.getByRole('button', { name: /đang/i }).closest('form')!);
    expect(fetcher).toHaveBeenCalledTimes(1);
    pending.resolve(json(owner));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/dashboard'));
    expect(fetcher).toHaveBeenCalledWith(
      '/api/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'linh@example.com', password: 'password-123' }),
      }),
    );
  });
  it.each([401, 409])('shows an actionable API error for HTTP %i', async (status) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json(
          {
            message: status === 401 ? 'Email hoặc mật khẩu không đúng.' : 'Email đã được sử dụng.',
          },
          status,
        ),
      ),
    );
    render(<AuthForm mode="login" />);
    const user = await fillLogin();
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      status === 401 ? /không đúng/ : /đã được sử dụng/,
    );
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeEnabled();
  });
});
