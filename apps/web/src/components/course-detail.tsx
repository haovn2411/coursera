'use client';

import Link from 'next/link';
import type { Course, Video } from '@/lib/types';
import { useResource } from '@/lib/use-resource';
import { ApiError } from '@/lib/api';
import { ErrorState, Loading } from './feedback';
import { VideoPlayer } from './video-player';

function readyLessons(course: Course) {
  return course.videos
    .filter((video) => video.status === 'READY')
    .sort((a, b) => a.position - b.position);
}
function Lessons({
  courseId,
  videos,
  currentId,
}: {
  courseId: string;
  videos: Video[];
  currentId?: string;
}) {
  return (
    <ol className="lesson-list" aria-label="Danh sách bài học">
      {videos.map((video, index) => (
        <li key={video.id}>
          <Link
            href={`/courses/${courseId}/watch/${video.id}`}
            aria-current={currentId === video.id ? 'page' : undefined}
          >
            <span className="lesson-number" aria-hidden="true">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span>{video.title}</span>
            <span className="lesson-play" aria-hidden="true">
              {currentId === video.id ? 'Đang xem' : '↗'}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function CourseDetailView({ courseId }: { courseId: string }) {
  const resource = useResource<Course>(`/courses/${encodeURIComponent(courseId)}`);
  if (resource.loading) return <Loading />;
  if (resource.error) return <ErrorState error={resource.error} retry={resource.reload} />;
  if (!resource.data) return null;
  const course = resource.data;
  const videos = readyLessons(course);
  return (
    <div className="course-detail">
      <Link href="/" className="back-link">
        ← Tất cả khóa học
      </Link>
      <div className="detail-hero">
        <div>
          <div className="actions">
            <span className="tag">Miễn phí</span>
            {course.status === 'DRAFT' && (
              <span className="tag neutral">Bản nháp · Chỉ tác giả xem được</span>
            )}
          </div>
          <h1>{course.title}</h1>
          <p className="description">{course.description}</p>
          <div className="creator">
            <span className="avatar">{course.owner.name.slice(0, 1)}</span>
            <span>
              Chia sẻ bởi <strong>{course.owner.name}</strong>
            </span>
          </div>
        </div>
        <aside className="course-start panel">
          <span className="small muted">KIẾN THỨC CHO MỌI NGƯỜI</span>
          <h2>Học theo cách của bạn.</h2>
          <p>{videos.length} bài học video. Miễn phí, không giới hạn sự tò mò.</p>
          {videos[0] ? (
            <Link className="button" href={`/courses/${course.id}/watch/${videos[0].id}`}>
              Bắt đầu học →
            </Link>
          ) : (
            <p className="muted">Chưa có video sẵn sàng.</p>
          )}
        </aside>
      </div>
      <section className="curriculum">
        <div className="section-heading">
          <h2>Nội dung khóa học</h2>
          <span className="muted">{videos.length} bài học</span>
        </div>
        <Lessons courseId={course.id} videos={videos} />
      </section>
    </div>
  );
}

export function WatchCourse({ courseId, videoId }: { courseId: string; videoId: string }) {
  const resource = useResource<Course>(`/courses/${encodeURIComponent(courseId)}`);
  if (resource.loading) return <Loading />;
  if (resource.error) return <ErrorState error={resource.error} retry={resource.reload} />;
  if (!resource.data) return null;
  const course = resource.data;
  const videos = readyLessons(course);
  const selected = videos.find((video) => video.id === videoId);
  // Membership and READY status must be established before mounting a player / requesting a URL.
  if (!selected) return <ErrorState error={new ApiError(404, 'Không tìm thấy bài học.')} />;
  const index = videos.findIndex((video) => video.id === videoId);
  return (
    <div className="watch-page">
      <Link className="back-link" href={`/courses/${course.id}`}>
        ← {course.title}
      </Link>
      <div className="watch-grid">
        <section>
          <VideoPlayer key={selected.id} videoId={selected.id} title={selected.title} />
          <div className="watch-heading">
            <p className="eyebrow">
              BÀI {index + 1} / {videos.length}
            </p>
            <h1>{selected.title}</h1>
            <p className="muted">
              {course.owner.name} · {course.title}
            </p>
          </div>
          <nav className="lesson-navigation" aria-label="Chuyển bài">
            {videos[index - 1] && (
              <Link
                className="button secondary"
                href={`/courses/${course.id}/watch/${videos[index - 1].id}`}
              >
                ← Bài trước
              </Link>
            )}
            {videos[index + 1] && (
              <Link className="button" href={`/courses/${course.id}/watch/${videos[index + 1].id}`}>
                Bài tiếp theo →
              </Link>
            )}
          </nav>
        </section>
        <aside className="watch-sidebar panel">
          <h2>Nội dung khóa học</h2>
          <Lessons courseId={course.id} videos={videos} currentId={videoId} />
        </aside>
      </div>
    </div>
  );
}
