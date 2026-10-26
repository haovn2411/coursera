import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { VideoPlayer } from './video-player';
import { WatchCourse, CourseDetailView } from './course-detail';
import { course, json } from '@/test/fixtures';

describe('watch safety and playback recovery', () => {
  // Break caught: requesting playback before course membership / READY status is established.
  it('never requests playback for a video from another course', async () => {
    const fetcher = vi.fn().mockResolvedValue(json(course));
    vi.stubGlobal('fetch', fetcher);
    render(<WatchCourse courseId="course-1" videoId="foreign-video" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/không tìm thấy/i);
    expect(fetcher.mock.calls.some(([url]) => String(url).includes('/playback'))).toBe(false);
  });
  it('does not reveal a draft when the API returns not found', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Not found' }, 404)));
    render(<CourseDetailView courseId="draft" />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/không tìm thấy/i);
    expect(screen.queryByText(course.title)).not.toBeInTheDocument();
  });
  it('only links READY lessons in position order', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json({
          ...course,
          videos: [
            course.videos[1],
            { id: 'pending', title: 'Chưa hoàn tất', position: 2, status: 'PENDING' },
            course.videos[0],
          ],
        }),
      ),
    );
    render(<CourseDetailView courseId="course-1" />);
    await screen.findByRole('heading', { name: course.title });
    expect(screen.queryByRole('link', { name: /Chưa hoàn tất/ })).not.toBeInTheDocument();
    const links = within(screen.getByRole('list', { name: 'Danh sách bài học' })).getAllByRole(
      'link',
    );
    expect(links[0]).toHaveAttribute('href', '/courses/course-1/watch/video-1');
    expect(links[1]).toHaveAttribute('href', '/courses/course-1/watch/video-2');
  });
  // Break caught: reusing an expired URL rather than requesting a fresh signed URL on retry.
  it('asks for a fresh signed URL after a media error and explicit retry', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({ url: 'https://storage.example/old', expiresIn: 900 }))
      .mockResolvedValueOnce(json({ url: 'https://storage.example/new', expiresIn: 900 }));
    vi.stubGlobal('fetch', fetcher);
    render(<VideoPlayer videoId="video-1" title="Bắt đầu" />);
    const video = await screen.findByLabelText('Video: Bắt đầu');
    await waitFor(() => expect(video).toHaveAttribute('src', 'https://storage.example/old'));
    fireEvent.error(video);
    expect(await screen.findByRole('alert')).toHaveTextContent(/hết hạn|không thể phát/i);
    await userEvent.click(screen.getByRole('button', { name: /thử lại/i }));
    await waitFor(() =>
      expect(screen.getByLabelText('Video: Bắt đầu')).toHaveAttribute(
        'src',
        'https://storage.example/new',
      ),
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
