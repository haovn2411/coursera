'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { CourseSummary, Page } from '@/lib/types';
import { useResource } from '@/lib/use-resource';
import { CourseCard } from './course-card';
import { ErrorState, Loading } from './feedback';

export function Catalog({ ownerView = false }: { ownerView?: boolean }) {
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: '12', query });
  const result = useResource<Page<CourseSummary>>(
    `${ownerView ? '/dashboard/courses' : '/courses'}?${params}`,
  );
  const totalPages = result.data
    ? Math.max(1, Math.ceil(result.data.total / result.data.limit))
    : 1;
  function search(event: React.FormEvent) {
    event.preventDefault();
    setQuery(draft.trim());
    setPage(1);
  }
  return (
    <section className="catalog" aria-label={ownerView ? 'Khóa học của tôi' : 'Danh mục khóa học'}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">{ownerView ? 'NỘI DUNG CỦA BẠN' : 'MỞ RA MỘT ĐIỀU MỚI'}</p>
          <h2>{ownerView ? 'Khóa học của tôi' : 'Khám phá khóa học'}</h2>
        </div>
        {ownerView && (
          <Link className="button" href="/dashboard/courses/new">
            + Tạo khóa học
          </Link>
        )}
      </div>
      <form role="search" onSubmit={search} className="search-form">
        <label className="sr-only" htmlFor="course-search">
          Tìm khóa học
        </label>
        <span className="search-icon" aria-hidden="true">
          ⌕
        </span>
        <input
          id="course-search"
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Bạn muốn học điều gì hôm nay?"
        />
        <button className="button" type="submit">
          Tìm kiếm
        </button>
      </form>
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorState error={result.error} retry={result.reload} />
      ) : (
        result.data && (
          <>
            <div className="results-meta">
              <p>
                {result.data.total} khóa học{query && <> cho “{query}”</>}
              </p>
              <span className="small muted">
                {ownerView ? 'Tự do chia sẻ. Tự do sáng tạo.' : 'Học theo nhịp độ của bạn.'}
              </span>
            </div>
            {result.data.items.length ? (
              <div className="course-grid">
                {result.data.items.map((course, index) => (
                  <CourseCard key={course.id} course={course} ownerView={ownerView} index={index} />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span className="empty-symbol" aria-hidden="true">
                  ↗
                </span>
                <h3>{query ? 'Chưa có khóa học phù hợp' : 'Chưa có khóa học nào'}</h3>
                <p className="muted">
                  {query
                    ? 'Thử một từ khóa khác hoặc xóa nội dung tìm kiếm.'
                    : ownerView
                      ? 'Kiến thức của bạn có thể là khởi đầu của ai đó. Tạo khóa học đầu tiên.'
                      : 'Những bài học mới đang chờ được chia sẻ. Hãy quay lại sau.'}
                </p>
                {query && (
                  <button
                    className="text-button"
                    onClick={() => {
                      setDraft('');
                      setQuery('');
                      setPage(1);
                    }}
                  >
                    Xóa tìm kiếm
                  </button>
                )}
              </div>
            )}
            {(totalPages > 1 || page > 1) && (
              <nav className="pagination" aria-label="Phân trang khóa học">
                <button
                  className="button secondary"
                  disabled={page === 1}
                  onClick={() => setPage((value) => value - 1)}
                >
                  Trang trước
                </button>
                <span aria-live="polite">
                  Trang {page} / {totalPages}
                </span>
                <button
                  className="button secondary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Trang sau
                </button>
              </nav>
            )}
          </>
        )
      )}
    </section>
  );
}
