import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CourseEditor, EditorRoute, NewCourse } from './course-editor';
import { AuthGate } from './auth-gate';
import { StorageXHR } from '@/test/xhr';
import { course, deferred, json, owner } from '@/test/fixtures';
const navigation = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
  usePathname: () => '/dashboard/courses/course-1',
}));

describe('course management', () => {
  // Break caught: leaking owner/status in writes and not persisting the editable metadata.
  it('creates a draft with only title and description', async () => {
    const fetcher = vi.fn().mockResolvedValue(json(course));
    vi.stubGlobal('fetch', fetcher);
    render(<NewCourse />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Tên khóa học'), 'Nhập môn TypeScript');
    await user.type(screen.getByLabelText('Mô tả'), 'Từ nền tảng đến thực hành.');
    await user.click(screen.getByRole('button', { name: 'Tạo bản nháp' }));
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/dashboard/courses/course-1'),
    );
    expect(fetcher).toHaveBeenCalledWith(
      '/api/courses',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ title: course.title, description: course.description }),
      }),
    );
  });
  // Break caught: an expired 15-minute session leaving no actionable route back to login.
  it.each(['create', 'edit'])(
    'offers a safe re-login link after an expired-session %s request',
    async (mode) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ message: 'Unauthorized' }, 401)));
      render(mode === 'create' ? <NewCourse /> : <CourseEditor initialCourse={course} />);
      const user = userEvent.setup();
      if (mode === 'create')
        await user.type(screen.getByLabelText('Tên khóa học'), 'Một khóa học mới');
      await user.click(
        screen.getByRole('button', { name: mode === 'create' ? 'Tạo bản nháp' : 'Lưu thay đổi' }),
      );
      const login = await screen.findByRole('link', { name: 'Đăng nhập lại' });
      expect(login).toHaveAttribute(
        'href',
        mode === 'create'
          ? '/login?returnTo=%2Fdashboard%2Fcourses%2Fnew'
          : '/login?returnTo=%2Fdashboard%2Fcourses%2Fcourse-1',
      );
    },
  );
  it('saves edited metadata via PATCH', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ ...course, title: 'Tiêu đề mới' }));
    vi.stubGlobal('fetch', fetcher);
    render(<CourseEditor initialCourse={course} />);
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText('Tên khóa học'));
    await user.type(screen.getByLabelText('Tên khóa học'), 'Tiêu đề mới');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/đã lưu/i);
    expect(fetcher).toHaveBeenCalledWith(
      '/api/courses/course-1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ title: 'Tiêu đề mới', description: course.description }),
      }),
    );
  });
  // Break caught: claiming published when backend rejects a course with no READY videos.
  it('shows a publish rejection without changing the draft badge', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json({ message: 'Cần ít nhất một video sẵn sàng' }, 409)),
    );
    render(<CourseEditor initialCourse={{ ...course, videos: [] }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Xuất bản' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cần ít nhất một video sẵn sàng');
    expect(screen.getByText('Bản nháp')).toBeInTheDocument();
  });
  it('unpublishes only after the API confirms the change', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ ...course, status: 'DRAFT' }));
    vi.stubGlobal('fetch', fetcher);
    render(<CourseEditor initialCourse={{ ...course, status: 'PUBLISHED' }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ngừng xuất bản' }));
    expect(await screen.findByText('Bản nháp')).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledWith(
      '/api/courses/course-1/unpublish',
      expect.objectContaining({ method: 'POST' }),
    );
  });
  // Break caught: destructive requests triggered without confirmation or after cancellation.
  it('requires confirmation for course deletion and supports cancellation', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    render(<CourseEditor initialCourse={course} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Xóa khóa học' }));
    expect(fetcher).not.toHaveBeenCalled();
    let dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Xóa khóa học' }));
    dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận xóa' }));
    await waitFor(() =>
      expect(fetcher).toHaveBeenCalledWith(
        '/api/courses/course-1',
        expect.objectContaining({ method: 'DELETE' }),
      ),
    );
  });
  it('requires confirmation for video deletion and removes it only after success', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    render(<CourseEditor initialCourse={course} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Xóa video Bắt đầu' }));
    expect(fetcher).not.toHaveBeenCalled();
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Xác nhận xóa' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Xóa video Bắt đầu' })).not.toBeInTheDocument(),
    );
    expect(fetcher).toHaveBeenCalledWith(
      '/api/videos/video-1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
  // Break caught: mouse-only sorting, sending just moved ids, or including PENDING ids.
  it('reorders READY videos via keyboard using the entire READY id list', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetcher);
    render(
      <CourseEditor
        initialCourse={{
          ...course,
          videos: [
            ...course.videos,
            { id: 'pending', title: 'Đang chờ', position: 2, status: 'PENDING' },
          ],
        }}
      />,
    );
    const button = screen.getByRole('button', { name: 'Di chuyển Thực hành lên' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(fetcher).toHaveBeenCalledWith(
        '/api/courses/course-1/video-order',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ videoIds: ['video-2', 'video-1'] }),
        }),
      ),
    );
    const lessons = within(screen.getByRole('list', { name: 'Quản lý bài học' })).getAllByRole(
      'listitem',
    );
    expect(lessons[0]).toHaveTextContent('Thực hành');
    expect(button).toHaveFocus();
  });
  it('does not present management controls to a different authenticated owner', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(
          json(
            url === '/api/auth/me'
              ? { ...owner, id: 'another-owner' }
              : { ...course, status: 'PUBLISHED' },
          ),
        ),
      ),
    );
    render(
      <AuthGate>
        <EditorRoute courseId="course-1" />
      </AuthGate>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/không tìm thấy/i);
    expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).not.toBeInTheDocument();
  });
  // Break caught: a successful reorder response dropping a video uploaded in parallel.
  it('preserves a newly verified upload when a preceding reorder finishes later', async () => {
    StorageXHR.requests = [];
    vi.stubGlobal('XMLHttpRequest', StorageXHR);
    const reorder = deferred<Response>();
    const fetcher = vi.fn((url: string) => {
      if (url.endsWith('/video-order')) return reorder.promise;
      if (url.endsWith('/upload-intent'))
        return Promise.resolve(
          json({
            videoId: 'new-video',
            upload: { url: 'https://storage.example', fields: { key: 'new-key' }, expiresIn: 600 },
          }),
        );
      return Promise.resolve(
        json({ id: 'new-video', title: 'Bài mới', position: 2, status: 'READY' }),
      );
    });
    vi.stubGlobal('fetch', fetcher);
    render(<CourseEditor initialCourse={course} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Di chuyển Thực hành lên' }));
    await user.type(screen.getByLabelText('Tên bài học'), 'Bài mới');
    await user.upload(
      screen.getByLabelText('Tệp video'),
      new File(['video'], 'new.mp4', { type: 'video/mp4' }),
    );
    await user.click(screen.getByRole('button', { name: 'Tải video lên' }));
    await waitFor(() => expect(StorageXHR.requests).toHaveLength(1));
    act(() => StorageXHR.requests[0].finish(204));
    await screen.findByRole('button', { name: 'Xóa video Bài mới' });
    reorder.resolve(new Response(null, { status: 204 }));
    await screen.findByText('Đã lưu thứ tự bài học.');
    expect(screen.getByRole('button', { name: 'Xóa video Bài mới' })).toBeInTheDocument();
  });
  it('preserves the old order when the reorder request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json({ message: 'Không thể lưu thứ tự' }, 409)),
    );
    render(<CourseEditor initialCourse={course} />);
    await userEvent.click(screen.getByRole('button', { name: 'Di chuyển Thực hành lên' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể lưu thứ tự');
    expect(
      within(screen.getByRole('list', { name: 'Quản lý bài học' })).getAllByRole('listitem')[0],
    ).toHaveTextContent('Bắt đầu');
  });
});
