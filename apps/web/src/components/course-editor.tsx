'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api, ApiError, errorMessage } from '@/lib/api';
import type { Course, Video } from '@/lib/types';
import { useResource } from '@/lib/use-resource';
import { ConfirmDialog } from './confirm-dialog';
import { useCurrentUser } from './auth-gate';
import { ErrorState, Loading } from './feedback';
import { VideoUploader } from './video-uploader';

function validMetadata(title: string, description: string) {
  if (!title.trim() || title.trim().length > 200) return 'Tên khóa học cần từ 1 đến 200 ký tự.';
  if (description.length > 10000) return 'Mô tả không được vượt quá 10.000 ký tự.';
  return '';
}
function MetadataFields({
  title,
  description,
  disabled,
  setTitle,
  setDescription,
}: {
  title: string;
  description: string;
  disabled: boolean;
  setTitle: (value: string) => void;
  setDescription: (value: string) => void;
}) {
  return (
    <>
      <div>
        <label htmlFor="course-title">Tên khóa học</label>
        <input
          id="course-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          required
          disabled={disabled}
          placeholder="Một điều bạn muốn chia sẻ…"
        />
      </div>
      <div>
        <label htmlFor="course-description">Mô tả</label>
        <textarea
          id="course-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={10000}
          rows={6}
          disabled={disabled}
          placeholder="Người học sẽ khám phá được điều gì?"
        />
        <small className="muted">{description.length.toLocaleString('vi-VN')} / 10.000 ký tự</small>
      </div>
    </>
  );
}

export function NewCourse() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [authRequired, setAuthRequired] = useState(false);
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    const invalid = validMetadata(title, description);
    setError(invalid);
    setAuthRequired(false);
    if (invalid) return;
    lock.current = true;
    setPending(true);
    try {
      const course = await api<Course>('/courses', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), description }),
      });
      router.replace(`/dashboard/courses/${course.id}`);
    } catch (cause) {
      setError(errorMessage(cause));
      setAuthRequired(cause instanceof ApiError && cause.status === 401);
    } finally {
      setPending(false);
      lock.current = false;
    }
  }
  return (
    <div className="narrow-page">
      <Link className="back-link" href="/dashboard">
        ← Góc của tôi
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CHIA SẺ ĐIỀU BẠN BIẾT</p>
          <h1>Tạo khóa học mới</h1>
          <p className="muted">Bắt đầu bằng một ý tưởng. Bạn có thể thêm video sau.</p>
        </div>
      </div>
      <form onSubmit={create} className="panel form-stack" noValidate>
        <MetadataFields
          title={title}
          description={description}
          disabled={pending}
          setTitle={setTitle}
          setDescription={setDescription}
        />
        <p className="notice">
          Khóa học mới ở trạng thái bản nháp. Chỉ bạn xem được cho đến khi chủ động xuất bản.
        </p>
        {error && (
          <div className="error-panel">
            <p role="alert">{error}</p>
            {authRequired && (
              <Link className="text-button" href="/login?returnTo=%2Fdashboard%2Fcourses%2Fnew">
                Đăng nhập lại
              </Link>
            )}
          </div>
        )}
        <button className="button" disabled={pending}>
          {pending ? 'Đang tạo…' : 'Tạo bản nháp'}
        </button>
      </form>
    </div>
  );
}

export function EditorRoute({ courseId }: { courseId: string }) {
  const user = useCurrentUser();
  const resource = useResource<Course>(`/courses/${encodeURIComponent(courseId)}`);
  if (resource.loading) return <Loading />;
  if (resource.error) return <ErrorState error={resource.error} retry={resource.reload} />;
  if (resource.data && resource.data.owner.id !== user?.id)
    return <ErrorState error={new ApiError(404, 'Không tìm thấy khóa học.')} />;
  return resource.data ? (
    <CourseEditor key={resource.data.id} initialCourse={resource.data} />
  ) : null;
}

export function CourseEditor({ initialCourse }: { initialCourse: Course }) {
  const router = useRouter();
  const [course, setCourse] = useState(initialCourse);
  const [title, setTitle] = useState(initialCourse.title);
  const [description, setDescription] = useState(initialCourse.description);
  const [error, setError] = useState('');
  const [authRequired, setAuthRequired] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const [deletion, setDeletion] = useState<{ video?: Video } | null>(null);
  const ready = course.videos
    .filter((video) => video.status === 'READY')
    .sort((a, b) => a.position - b.position);
  const waiting = course.videos.filter((video) => video.status === 'PENDING');
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError('');
    setMessage('');
    setAuthRequired(false);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
      setAuthRequired(cause instanceof ApiError && cause.status === 401);
      setDeletion(null);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  function merge(updated: Course) {
    setCourse((current) => ({ ...current, ...updated, videos: updated.videos ?? current.videos }));
  }
  function save(event: React.FormEvent) {
    event.preventDefault();
    const invalid = validMetadata(title, description);
    if (invalid) {
      setError(invalid);
      return;
    }
    void run(async () => {
      const updated = await api<Course>(`/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: title.trim(), description }),
      });
      merge(updated);
      setMessage('Đã lưu thông tin khóa học.');
    });
  }
  function publish() {
    void run(async () => {
      const updated = await api<Course>(
        `/courses/${course.id}/${course.status === 'PUBLISHED' ? 'unpublish' : 'publish'}`,
        { method: 'POST' },
      );
      merge(updated);
      setMessage(
        updated.status === 'PUBLISHED'
          ? 'Khóa học đã được xuất bản.'
          : 'Khóa học đã trở về bản nháp.',
      );
    });
  }
  function move(video: Video, delta: number, button: HTMLButtonElement) {
    const next = [...ready];
    const index = next.findIndex((item) => item.id === video.id);
    if (!next[index + delta]) return;
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    void run(async () => {
      await api(`/courses/${course.id}/video-order`, {
        method: 'PUT',
        body: JSON.stringify({ videoIds: next.map((item) => item.id) }),
      });
      const orderedIds = new Set(next.map((item) => item.id));
      setCourse((current) => ({
        ...current,
        videos: [
          ...next.map((item, position) => ({ ...item, position })),
          ...current.videos.filter((item) => !orderedIds.has(item.id)),
        ],
      }));
      setMessage('Đã lưu thứ tự bài học.');
      // Reordering never loses keyboard context, even though the pressed button may now be disabled.
      requestAnimationFrame(() => {
        const row = document.getElementById(`lesson-${video.id}`);
        const target = button.disabled
          ? row?.querySelector<HTMLButtonElement>('button:not(:disabled)')
          : button;
        target?.focus();
      });
    });
  }
  function confirmDelete() {
    if (!deletion) return;
    void run(async () => {
      if (deletion.video) {
        const id = deletion.video.id;
        await api(`/videos/${id}`, { method: 'DELETE' });
        setCourse((current) => ({
          ...current,
          videos: current.videos.filter((video) => video.id !== id),
        }));
        setDeletion(null);
        setMessage('Đã xóa video.');
      } else {
        await api(`/courses/${course.id}`, { method: 'DELETE' });
        setDeletion(null);
        router.replace('/dashboard');
        router.refresh();
      }
    });
  }
  function uploaded(video: Video) {
    setCourse((current) => ({
      ...current,
      videos: [...current.videos.filter((item) => item.id !== video.id), video],
    }));
  }
  return (
    <div className="editor-page">
      <Link className="back-link" href="/dashboard">
        ← Góc của tôi
      </Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">KHÓA HỌC CỦA BẠN</p>
          <h1>Không gian biên soạn</h1>
          <p className="muted">{course.title}</p>
        </div>
        <span className={course.status === 'PUBLISHED' ? 'tag' : 'tag neutral'}>
          {course.status === 'PUBLISHED' ? 'Đã xuất bản' : 'Bản nháp'}
        </span>
      </div>
      {error && (
        <div className="error-panel">
          <p role="alert">{error}</p>
          {authRequired && (
            <Link
              className="text-button"
              href={`/login?returnTo=${encodeURIComponent(`/dashboard/courses/${course.id}`)}`}
            >
              Đăng nhập lại
            </Link>
          )}
        </div>
      )}
      {message && (
        <p role="status" className="success-text notice">
          {message}
        </p>
      )}
      <div className="editor-grid">
        <div className="editor-main">
          <form className="panel form-stack" onSubmit={save} noValidate>
            <h2>Thông tin khóa học</h2>
            <MetadataFields
              title={title}
              description={description}
              disabled={pending}
              setTitle={setTitle}
              setDescription={setDescription}
            />
            <div>
              <button className="button" disabled={pending}>
                Lưu thay đổi
              </button>
            </div>
          </form>
          <section className="panel">
            <div className="section-heading">
              <h2>Bài học</h2>
              <span className="muted small">
                {ready.length} sẵn sàng · {waiting.length} đang chờ
              </span>
            </div>
            <p className="muted small">
              Dùng nút lên / xuống để thay đổi thứ tự. Thứ tự chỉ được cập nhật sau khi máy chủ xác
              nhận.
            </p>
            {course.videos.length ? (
              <ol className="editor-lessons" aria-label="Quản lý bài học">
                {[...ready, ...waiting].map((video, index) => (
                  <li key={video.id} id={`lesson-${video.id}`}>
                    <span className="lesson-number" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="lesson-info">
                      <strong>{video.title}</strong>
                      <span className="small muted">
                        {video.status === 'READY' ? 'Sẵn sàng' : 'Đang chờ · chưa xác minh'}
                      </span>
                    </div>
                    <div className="lesson-controls">
                      {video.status === 'READY' && (
                        <>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`Di chuyển ${video.title} lên`}
                            disabled={pending || index === 0}
                            onClick={(event) => move(video, -1, event.currentTarget)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`Di chuyển ${video.title} xuống`}
                            disabled={pending || index === ready.length - 1}
                            onClick={(event) => move(video, 1, event.currentTarget)}
                          >
                            ↓
                          </button>
                          <Link
                            className="icon-button"
                            href={`/courses/${course.id}/watch/${video.id}`}
                            aria-label={`Xem video ${video.title}`}
                          >
                            ↗
                          </Link>
                        </>
                      )}
                      <button
                        type="button"
                        className="text-button danger-text"
                        aria-label={`Xóa video ${video.title}`}
                        disabled={pending}
                        onClick={() => setDeletion({ video })}
                      >
                        Xóa
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="empty-state compact">
                <p>Chưa có bài học. Thêm video đầu tiên bên dưới.</p>
              </div>
            )}
            {!!waiting.length && (
              <p className="notice small">
                Video đang chờ không xuất hiện với người học. Nếu đã đóng trang khi tải lên, hãy xóa
                video chờ và tải lại. Giới hạn tài khoản tính cả video chờ.
              </p>
            )}
          </section>
          <VideoUploader courseId={course.id} onUploaded={uploaded} />
        </div>
        <aside className="editor-sidebar">
          <section className="panel">
            <h2>Chia sẻ kiến thức</h2>
            <p className="muted">
              {course.status === 'PUBLISHED'
                ? 'Khóa học đang mở cho mọi người. Ngừng xuất bản để đưa về bản nháp.'
                : 'Xuất bản khi có ít nhất một video sẵn sàng. Bạn quyết định khi nào khóa học được công khai.'}
            </p>
            <button
              className="button full-width"
              type="button"
              disabled={pending}
              onClick={publish}
            >
              {course.status === 'PUBLISHED' ? 'Ngừng xuất bản' : 'Xuất bản'}
            </button>
            <Link className="button secondary full-width" href={`/courses/${course.id}`}>
              Xem khóa học ↗
            </Link>
            <p className="small muted">
              Cần ngừng xuất bản trước khi xóa video sẵn sàng cuối cùng.
            </p>
          </section>
          <section className="panel danger-zone">
            <h2>Xóa khóa học</h2>
            <p className="muted">
              Xóa toàn bộ khóa học và các video liên quan. Không thể khôi phục.
            </p>
            <button
              type="button"
              className="button secondary danger-text"
              disabled={pending}
              onClick={() => setDeletion({})}
            >
              Xóa khóa học
            </button>
          </section>
        </aside>
      </div>
      {deletion && (
        <ConfirmDialog
          title={deletion.video ? 'Xóa bài học này?' : 'Xóa toàn bộ khóa học?'}
          description={
            deletion.video
              ? `Bạn sắp xóa “${deletion.video.title}”. Video sẽ không còn được cấp liên kết phát mới.`
              : `Bạn sắp xóa “${course.title}” và toàn bộ video của khóa học.`
          }
          busy={pending}
          onCancel={() => setDeletion(null)}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}
