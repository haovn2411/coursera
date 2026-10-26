import Link from 'next/link';
import { Catalog } from '@/components/catalog';

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="eyebrow-line" />
            KHỞI ĐẦU TỪ SỰ TÒ MÒ
          </p>
          <h1>
            Kiến thức mở.
            <br />
            <span>Cơ hội mới.</span>
          </h1>
          <p className="hero-description">
            Một bài học có thể mở ra một hướng đi.
            <br className="desktop-break" /> Học miễn phí, chia sẻ điều bạn biết và cùng nhau tiến
            xa hơn.
          </p>
          <div className="actions">
            <a className="button" href="#courses">
              Tìm điều bạn muốn học <span aria-hidden="true">↗</span>
            </a>
            <Link className="hero-secondary" href="/dashboard/courses/new">
              Chia sẻ kiến thức <span aria-hidden="true">→</span>
            </Link>
          </div>
          <p className="hero-footnote">
            <span aria-hidden="true">✓</span> Miễn phí để học. Tự do để chia sẻ.
          </p>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <span className="visual-grid" />
          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />
          <div className="learning-card">
            <div className="learning-card-top">
              <span>THÊM MỘT GÓC NHÌN</span>
              <span>↗</span>
            </div>
            <div className="book-shape">
              <span />
              <span />
              <span />
            </div>
            <div className="learning-card-bottom">
              Hôm nay,
              <br />
              học điều mới.
            </div>
          </div>
          <div className="floating-note note-top">
            Sự tò mò
            <br />
            <strong>không có giới hạn.</strong>
          </div>
          <div className="floating-note note-bottom">
            <span className="note-play">▶</span>
            <span>
              Học theo nhịp độ
              <br />
              <strong>của chính bạn.</strong>
            </span>
          </div>
          <span className="visual-spark">✳</span>
        </div>
      </section>
      <div className="manifesto-strip">
        <p>Chia sẻ để hiểu sâu hơn.</p>
        <span aria-hidden="true">✳</span>
        <p>Học để mở rộng thế giới.</p>
        <span aria-hidden="true">✳</span>
        <p>Kiến thức dành cho tất cả.</p>
      </div>
      <div id="courses">
        <Catalog />
      </div>
      <section className="share-banner">
        <div>
          <p className="eyebrow">ĐIỀU BẠN BIẾT CÓ GIÁ TRỊ</p>
          <h2>
            Biến kinh nghiệm của bạn
            <br />
            thành bài học cho cộng đồng.
          </h2>
          <p>Không cần là chuyên gia để bắt đầu chia sẻ.</p>
        </div>
        <Link className="button" href="/dashboard/courses/new">
          Tạo khóa học đầu tiên ↗
        </Link>
      </section>
    </>
  );
}
