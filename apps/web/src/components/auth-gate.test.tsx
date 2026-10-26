import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthGate } from './auth-gate';
import { Header } from './header';
import { deferred, json, owner } from '@/test/fixtures';
const navigation = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  pathname: '/dashboard/courses/new',
}));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => navigation.pathname,
}));
beforeEach(() => {
  navigation.replace.mockReset();
  navigation.pathname = '/dashboard/courses/new';
});

describe('authenticated boundaries', () => {
  // Break caught: rendering protected content before auth/me or redirecting on a transient outage.
  it('keeps protected content hidden until auth/me succeeds', async () => {
    const pending = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(pending.promise));
    render(
      <AuthGate>
        <p>Nội dung riêng</p>
      </AuthGate>,
    );
    expect(screen.queryByText('Nội dung riêng')).not.toBeInTheDocument();
    pending.resolve(json(owner));
    expect(await screen.findByText('Nội dung riêng')).toBeInTheDocument();
  });
  it('redirects a missing session with a safe internal return path', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Unauthorized' }, 401)));
    render(
      <AuthGate>
        <p>Nội dung riêng</p>
      </AuthGate>,
    );
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith(
        '/login?returnTo=%2Fdashboard%2Fcourses%2Fnew',
      ),
    );
    expect(screen.queryByText('Nội dung riêng')).not.toBeInTheDocument();
  });
  it('shows retry rather than pretending a server failure means logged out', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json({ message: 'Mất kết nối máy chủ' }, 503))
        .mockResolvedValueOnce(json(owner)),
    );
    render(
      <AuthGate>
        <p>Nội dung riêng</p>
      </AuthGate>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Mất kết nối máy chủ');
    expect(navigation.replace).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Nội dung riêng')).toBeInTheDocument();
  });
  // Break caught: persistent Next layouts retaining an expired identity across protected routes.
  it('rechecks auth/me when navigating to another protected route', async () => {
    const expired = deferred<Response>();
    const fetcher = vi.fn().mockResolvedValueOnce(json(owner)).mockReturnValueOnce(expired.promise);
    vi.stubGlobal('fetch', fetcher);
    const view = render(
      <AuthGate>
        <p>Nội dung riêng</p>
      </AuthGate>,
    );
    await screen.findByText('Nội dung riêng');
    navigation.pathname = '/dashboard/courses/another';
    view.rerender(
      <AuthGate>
        <p>Nội dung riêng</p>
      </AuthGate>,
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Nội dung riêng')).not.toBeInTheDocument();
    expired.resolve(json({ message: 'Unauthorized' }, 401));
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith(
        '/login?returnTo=%2Fdashboard%2Fcourses%2Fanother',
      ),
    );
  });
  it('logs out via POST and only clears the displayed session after success', async () => {
    const pending = deferred<Response>();
    const fetcher = vi.fn().mockResolvedValueOnce(json(owner)).mockReturnValueOnce(pending.promise);
    vi.stubGlobal('fetch', fetcher);
    render(<Header />);
    await userEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
    expect(screen.getByText(owner.name)).toBeInTheDocument();
    pending.resolve(new Response(null, { status: 204 }));
    expect(await screen.findByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument();
    expect(fetcher).toHaveBeenLastCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
