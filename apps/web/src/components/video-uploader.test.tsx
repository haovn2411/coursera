import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VideoUploader } from './video-uploader';
import { StorageXHR } from '@/test/xhr';
import { deferred, json } from '@/test/fixtures';
const intent = {
  videoId: 'new-video',
  upload: {
    url: 'https://storage.example/bucket',
    fields: { key: 'random/key', policy: 'signed-policy', 'Content-Type': 'video/mp4' },
    expiresIn: 600,
  },
};

beforeEach(() => {
  StorageXHR.requests = [];
  vi.stubGlobal('XMLHttpRequest', StorageXHR);
});
async function startUpload() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Tên bài học'), 'Bài mới');
  await user.upload(
    screen.getByLabelText('Tệp video'),
    new File(['video-bytes'], 'lesson.mp4', { type: 'video/mp4' }),
  );
  await user.click(screen.getByRole('button', { name: 'Tải video lên' }));
  await waitFor(() => expect(StorageXHR.requests).toHaveLength(1));
  return StorageXHR.requests[0];
}

describe('VideoUploader', () => {
  // Break caught: missing policy fields, false READY after storage success, complete before 2xx.
  it('uploads policy fields by XHR, reports progress, and awaits API verification before READY', async () => {
    const complete = deferred<Response>();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json(intent))
      .mockReturnValueOnce(complete.promise);
    vi.stubGlobal('fetch', fetcher);
    const uploaded = vi.fn();
    render(<VideoUploader courseId="course-1" onUploaded={uploaded} />);
    const xhr = await startUpload();
    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe('https://storage.example/bucket');
    expect(xhr.body?.get('key')).toBe('random/key');
    expect(xhr.body?.get('policy')).toBe('signed-policy');
    expect(xhr.body?.get('file')).toBeInstanceOf(File);
    expect(fetcher).toHaveBeenCalledTimes(1);
    act(() => xhr.progress(6, 12));
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '50');
    act(() => xhr.finish(204));
    await waitFor(() =>
      expect(fetcher).toHaveBeenLastCalledWith(
        '/api/videos/new-video/complete',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent(/xác minh/i);
    expect(uploaded).not.toHaveBeenCalled();
    complete.resolve(json({ id: 'new-video', title: 'Bài mới', position: 2, status: 'READY' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/sẵn sàng/i));
    expect(uploaded).toHaveBeenCalledTimes(1);
  });
  it.each(['network', 's3'])(
    'does not complete after %s failure and retries only on request',
    async (failure) => {
      const fetcher = vi.fn().mockResolvedValue(json(intent));
      vi.stubGlobal('fetch', fetcher);
      render(<VideoUploader courseId="course-1" onUploaded={vi.fn()} />);
      const xhr = await startUpload();
      act(() => (failure === 'network' ? xhr.fail() : xhr.finish(403)));
      expect(await screen.findByRole('alert')).toHaveTextContent(/thất bại|không thể/i);
      expect(fetcher.mock.calls.some(([url]) => String(url).includes('/complete'))).toBe(false);
      expect(screen.queryByText(/sẵn sàng/i)).not.toBeInTheDocument();
      expect(StorageXHR.requests).toHaveLength(1);
      await userEvent.click(screen.getByRole('button', { name: 'Thử lại tải lên' }));
      await waitFor(() => expect(StorageXHR.requests).toHaveLength(2));
    },
  );
  it('retries failed verification without uploading the object a second time', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json(intent))
      .mockResolvedValueOnce(json({ message: 'Chưa xác minh được object' }, 409))
      .mockResolvedValueOnce(
        json({ id: 'new-video', title: 'Bài mới', position: 2, status: 'READY' }),
      );
    vi.stubGlobal('fetch', fetcher);
    render(<VideoUploader courseId="course-1" onUploaded={vi.fn()} />);
    const xhr = await startUpload();
    act(() => xhr.finish(204));
    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa xác minh được object');
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại xác minh' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/sẵn sàng/i));
    expect(StorageXHR.requests).toHaveLength(1);
  });
  it('never displays a fresh component as READY after a previous pending intent', () => {
    render(<VideoUploader courseId="course-1" onUploaded={vi.fn()} />);
    expect(screen.queryByText(/sẵn sàng/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải video lên' })).toBeEnabled();
  });
  it('rejects unsupported video MIME before requesting an intent', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<VideoUploader courseId="course-1" onUploaded={vi.fn()} />);
    const user = userEvent.setup({ applyAccept: false });
    await user.type(screen.getByLabelText('Tên bài học'), 'Không hợp lệ');
    await user.upload(
      screen.getByLabelText('Tệp video'),
      new File(['<html>'], 'bad.html', { type: 'text/html' }),
    );
    await user.click(screen.getByRole('button', { name: 'Tải video lên' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/MP4|WebM/);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
