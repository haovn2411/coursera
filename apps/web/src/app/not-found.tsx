import Link from 'next/link';
export default function NotFound() {
  return (
    <section className="empty-state not-found">
      <p className="eyebrow">404 · TRANG KHÔNG TỒN TẠI</p>
      <h1>Có lẽ bạn đã đi lạc một chút.</h1>
      <p className="muted">Nội dung này không tồn tại hoặc không còn được chia sẻ.</p>
      <Link className="button" href="/">
        Khám phá khóa học →
      </Link>
    </section>
  );
}
