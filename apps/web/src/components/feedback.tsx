import Link from 'next/link';
import { ApiError, errorMessage } from '@/lib/api';

export function Loading({ children = 'Đang tải nội dung…' }: { children?: React.ReactNode }) {
  return (
    <div role="status" className="loading">
      <span className="spinner" aria-hidden="true" />
      {children}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="error-panel">
      <p role="alert">{errorMessage(error)}</p>
      <div className="actions">
        {retry && (
          <button type="button" className="button secondary" onClick={retry}>
            Thử lại
          </button>
        )}
        {error instanceof ApiError && error.status === 401 && (
          <Link className="button" href="/login?returnTo=%2Fdashboard">
            Đăng nhập lại
          </Link>
        )}
      </div>
    </div>
  );
}
