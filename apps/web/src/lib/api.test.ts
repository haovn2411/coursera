import { describe, expect, it, vi } from 'vitest';
import { api, ApiError, safeReturnTo } from './api';
import { json } from '@/test/fixtures';

describe('same-origin API boundary', () => {
  // Break caught: dropping credentials or sending the browser to the internal host.
  it('sends JSON through the same-origin proxy with cookie credentials', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ id: 'new' }));
    vi.stubGlobal('fetch', fetcher);
    expect(
      await api('/courses', { method: 'POST', body: JSON.stringify({ title: 'Mới' }) }),
    ).toEqual({ id: 'new' });
    expect(fetcher).toHaveBeenCalledWith(
      '/api/courses',
      expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }),
    );
    const options = fetcher.mock.calls[0][1] as RequestInit;
    expect(new Headers(options.headers).get('Content-Type')).toBe('application/json');
  });
  it('preserves API error status and field validation instead of treating errors as success', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          json({ message: 'Dữ liệu không hợp lệ', errors: { email: ['Email đã được dùng'] } }, 409),
        ),
    );
    const error = await api('/auth/register', { method: 'POST' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, fields: { email: ['Email đã được dùng'] } });
  });
  it('accepts an empty successful delete response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(api('/courses/one', { method: 'DELETE' })).resolves.toBeUndefined();
  });
});

describe('safe internal returnTo', () => {
  // Break caught: open redirects including encoded slash, backslash and control characters.
  it.each([
    ['https://evil.example', '/dashboard'],
    ['//evil.example', '/dashboard'],
    ['/\\evil.example', '/dashboard'],
    ['/%2f%2fevil.example', '/dashboard'],
    ['/%5cevil.example', '/dashboard'],
    ['/ok\n//evil.example', '/dashboard'],
    ['javascript:alert(1)', '/dashboard'],
    ['/api/auth/logout', '/dashboard'],
    ['/login?returnTo=/login', '/dashboard'],
    [undefined, '/dashboard'],
    ['/courses/course-1?tab=videos', '/courses/course-1?tab=videos'],
  ])('maps %s to %s', (value, expected) => expect(safeReturnTo(value)).toBe(expected));
});
