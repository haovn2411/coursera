import Link from 'next/link';
import type { CourseSummary } from '@/lib/types';

export function CourseCard({
  course,
  ownerView = false,
  index = 0,
}: {
  course: CourseSummary;
  ownerView?: boolean;
  index?: number;
}) {
  return (
    <article className="course-card">
      <div className={`course-art art-${index % 3}`} aria-hidden="true">
        <span className="art-orbit" />
        <span className="art-letter">
          {course.title.trim().slice(0, 1).toLocaleUpperCase('vi')}
        </span>
        <span className="art-label">OPEN KNOWLEDGE</span>
      </div>
      <div className="course-card-body">
        <div className="card-meta">
          <span className="tag">
            {ownerView ? (course.status === 'PUBLISHED' ? 'Đã xuất bản' : 'Bản nháp') : 'Miễn phí'}
          </span>
          <span className="small muted">{course._count.videos} video</span>
        </div>
        <h3>
          <Link href={ownerView ? `/dashboard/courses/${course.id}` : `/courses/${course.id}`}>
            {course.title}
          </Link>
        </h3>
        <p className="card-description">{course.description || 'Khám phá nội dung khóa học.'}</p>
        <div className="card-footer">
          <span className="avatar" aria-hidden="true">
            {course.owner.name.trim().slice(0, 1)}
          </span>
          <span>{course.owner.name}</span>
          <span className="card-arrow" aria-hidden="true">
            ↗
          </span>
        </div>
      </div>
    </article>
  );
}
