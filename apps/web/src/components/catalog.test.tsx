import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Catalog } from './catalog';
import { course, deferred, json, page } from '@/test/fixtures';

describe('Catalog', () => {
  // Break caught: missing pending/empty/error states and unencoded or stale search requests.
  it('shows loading and then a genuine empty state', async () => {
    const request = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(request.promise));
    render(<Catalog />);
    expect(screen.getByRole('status')).toHaveTextContent(/đang tải/i);
    request.resolve(json({ items: [], total: 0, page: 1, limit: 12 }));
    expect(await screen.findByText(/chưa có khóa học/i)).toBeInTheDocument();
  });
  it('recovers from an API error with an explicit retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(json({ message: 'Máy chủ tạm ngừng' }, 503))
        .mockResolvedValueOnce(json(page)),
    );
    render(<Catalog />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ tạm ngừng');
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('link', { name: course.title })).toHaveAttribute(
      'href',
      '/courses/course-1',
    );
  });
  it('searches in Vietnamese and sends page 2 without losing the query', async () => {
    const fetcher = vi.fn(() => Promise.resolve(json({ ...page, total: 25 })));
    vi.stubGlobal('fetch', fetcher);
    render(<Catalog />);
    await screen.findByRole('link', { name: course.title });
    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Tìm khóa học' }), 'lập trình');
    await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }));
    await waitFor(() =>
      expect(fetcher).toHaveBeenCalledWith(
        '/api/courses?page=1&limit=12&query=l%E1%BA%ADp+tr%C3%ACnh',
        expect.anything(),
      ),
    );
    await screen.findByRole('link', { name: course.title });
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() =>
      expect(fetcher).toHaveBeenCalledWith(
        '/api/courses?page=2&limit=12&query=l%E1%BA%ADp+tr%C3%ACnh',
        expect.anything(),
      ),
    );
  });
});
