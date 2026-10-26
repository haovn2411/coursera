import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Dashboard } from './dashboard';
import { course, deferred, json, page } from '@/test/fixtures';

describe('personal dashboard', () => {
  // Break caught: fabricated zeros before loading, invented metrics, or public catalog as personal content.
  it('waits for backend values and renders only its three real aggregates', async () => {
    const summary = deferred<Response>();
    const fetcher = vi.fn((url: string) =>
      url === '/api/dashboard' ? summary.promise : Promise.resolve(json(page)),
    );
    vi.stubGlobal('fetch', fetcher);
    render(<Dashboard />);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    summary.resolve(json({ courseCount: 7, publishedCourseCount: 3, videoCount: 29 }));
    const stats = await screen.findByRole('region', { name: 'Số liệu nội dung' });
    expect(within(stats).getByText('7')).toBeInTheDocument();
    expect(within(stats).getByText('3')).toBeInTheDocument();
    expect(within(stats).getByText('29')).toBeInTheDocument();
    expect(within(stats).queryByText(/lượt xem|tiến độ/i)).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: course.title })).toHaveAttribute(
      'href',
      '/dashboard/courses/course-1',
    );
    expect(fetcher).toHaveBeenCalledWith(
      '/api/dashboard/courses?page=1&limit=12&query=',
      expect.anything(),
    );
  });
  it('paginates the owner list without replacing summary values with fake data', async () => {
    const fetcher = vi.fn((url: string) =>
      Promise.resolve(
        json(
          url === '/api/dashboard'
            ? { courseCount: 13, publishedCourseCount: 2, videoCount: 4 }
            : { ...page, total: 13 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    render(<Dashboard />);
    await screen.findByRole('link', { name: course.title });
    await userEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() =>
      expect(fetcher).toHaveBeenCalledWith(
        '/api/dashboard/courses?page=2&limit=12&query=',
        expect.anything(),
      ),
    );
  });
});
