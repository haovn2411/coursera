'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, errorMessage } from '@/lib/api';
import type { PublicUser } from '@/lib/types';
import { useResource } from '@/lib/use-resource';

export function Header() {
  const auth = useResource<PublicUser>('/auth/me');
  const [signedOut, setSignedOut] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const router = useRouter();
  const pathname = usePathname();
  const reloadAuth = auth.reload;
  useEffect(() => {
    function changed() {
      setSignedOut(false);
      reloadAuth();
    }
    window.addEventListener('auth-changed', changed);
    return () => window.removeEventListener('auth-changed', changed);
  }, [reloadAuth]);
  async function logout() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      await api('/auth/logout', { method: 'POST' });
      setSignedOut(true);
      router.replace('/');
      router.refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  const user = signedOut ? null : auth.data;
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href="/" aria-label="Open Courses — Trang chủ">
          <span className="brand-mark" aria-hidden="true">
            oc
          </span>
          <span>
            Open<span className="brand-light">Courses</span>
          </span>
        </Link>
        <nav aria-label="Điều hướng chính">
          <Link
            className={pathname === '/' ? 'nav-link active' : 'nav-link'}
            href="/"
            aria-current={pathname === '/' ? 'page' : undefined}
          >
            Khám phá
          </Link>
          <Link
            className={pathname?.startsWith('/dashboard') ? 'nav-link active' : 'nav-link'}
            href="/dashboard"
            aria-current={pathname?.startsWith('/dashboard') ? 'page' : undefined}
          >
            Góc của tôi
          </Link>
        </nav>
        <div className="header-account">
          {auth.loading && !signedOut ? (
            <span className="small muted" role="status">
              Đang kết nối…
            </span>
          ) : user ? (
            <>
              <span className="user-name">{user.name}</span>
              <button className="text-button" disabled={pending} onClick={logout}>
                {pending ? 'Đang thoát…' : 'Đăng xuất'}
              </button>
            </>
          ) : (
            <>
              <Link className="nav-link" href="/login">
                Đăng nhập
              </Link>
              <Link className="button small-button" href="/register">
                Bắt đầu miễn phí
              </Link>
            </>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="header-error">
          {error}
        </p>
      )}
      {!signedOut &&
        !!auth.error &&
        !(auth.error instanceof ApiError && auth.error.status === 401) && (
          <p className="header-error" role="alert">
            Không thể kiểm tra phiên đăng nhập.{' '}
            <button className="text-button" onClick={auth.reload}>
              Thử lại
            </button>
          </p>
        )}
    </header>
  );
}
