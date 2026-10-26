'use client';
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="error-panel">
      <h1>Đã có sự cố xảy ra.</h1>
      <p role="alert">Không thể hiển thị trang này. Vui lòng thử lại sau.</p>
      <button className="button" onClick={reset}>
        Thử lại
      </button>
    </section>
  );
}
