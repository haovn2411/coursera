import type { Metadata } from 'next';
import Link from 'next/link';
import { Header } from '@/components/header';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Open Courses — Kiến thức mở, cơ hội mới', template: '%s | Open Courses' },
  description:
    'Học miễn phí, chia sẻ kiến thức, mở ra những khả năng mới. Khám phá các khóa học video từ cộng đồng Open Courses.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body>
        <a className="skip-link" href="#main-content">
          Chuyển đến nội dung chính
        </a>
        <Header />
        <main id="main-content" className="site-main">
          {children}
        </main>
        <footer className="site-footer">
          <Link className="footer-brand" href="/">
            Open Courses
          </Link>
          <p>Kiến thức mở. Cơ hội không giới hạn.</p>
          <span className="small muted">Được chia sẻ bởi cộng đồng, dành cho mọi người.</span>
        </footer>
      </body>
    </html>
  );
}
