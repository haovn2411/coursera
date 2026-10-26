'use client';

import Link from 'next/link';
import type { DashboardSummary } from '@/lib/types';
import { useResource } from '@/lib/use-resource';
import { Catalog } from './catalog';
import { ErrorState, Loading } from './feedback';

export function Dashboard() {
  const summary = useResource<DashboardSummary>('/dashboard');
  return (
    <div className="dashboard">
      <div className="page-heading">
        <div>
          <p className="eyebrow">KHÔNG GIAN SÁNG TẠO</p>
          <h1>Góc của tôi</h1>
          <p className="muted">Điều bạn biết hôm nay, có thể giúp ai đó ngày mai.</p>
        </div>
        <Link className="back-link" href="/">
          Khám phá khóa học ↗
        </Link>
      </div>
      {summary.loading ? (
        <Loading>Đang tải số liệu…</Loading>
      ) : summary.error ? (
        <ErrorState error={summary.error} retry={summary.reload} />
      ) : (
        summary.data && (
          <section className="stats-grid" aria-label="Số liệu nội dung">
            <dl className="stat">
              <dt>Tổng khóa học</dt>
              <dd>{summary.data.courseCount.toLocaleString('vi-VN')}</dd>
              <p>Những điều bạn đã bắt đầu</p>
            </dl>
            <dl className="stat">
              <dt>Đã xuất bản</dt>
              <dd>{summary.data.publishedCourseCount.toLocaleString('vi-VN')}</dd>
              <p>Sẵn sàng cho mọi người khám phá</p>
            </dl>
            <dl className="stat">
              <dt>Video sẵn sàng</dt>
              <dd>{summary.data.videoCount.toLocaleString('vi-VN')}</dd>
              <p>Chỉ tính video đã xác minh</p>
            </dl>
          </section>
        )
      )}
      <Catalog ownerView />
    </div>
  );
}
