'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api, ApiError, safeReturnTo } from '@/lib/api';
import type { PublicUser } from '@/lib/types';

export function AuthForm({ mode, returnTo }: { mode: 'login' | 'register'; returnTo?: string }) {
  const register = mode === 'register';
  const router = useRouter();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const destination = safeReturnTo(returnTo);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setError('');
    setFields({});
    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') || '').trim();
    const password = String(data.get('password') || '');
    const name = String(data.get('name') || '').trim();
    const invalid: Record<string, string[]> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid.email = ['Vui lòng nhập email hợp lệ.'];
    if (password.length < (register ? 10 : 1) || password.length > 128)
      invalid.password = [
        register
          ? 'Mật khẩu cần từ 10 đến 128 ký tự.'
          : 'Vui lòng nhập mật khẩu (tối đa 128 ký tự).',
      ];
    if (register && (!name || name.length > 100))
      invalid.name = ['Tên hiển thị cần từ 1 đến 100 ký tự.'];
    if (Object.keys(invalid).length) {
      setFields(invalid);
      setError(Object.values(invalid).flat().join(' '));
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      await api<PublicUser>(`/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify(register ? { name, email, password } : { email, password }),
      });
      window.dispatchEvent(new Event('auth-changed'));
      router.replace(destination);
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiError) {
        setFields(cause.fields);
        setError(cause.status === 401 ? 'Email hoặc mật khẩu không đúng.' : cause.message);
      } else setError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  const fieldError = (name: string) =>
    fields[name]?.length ? (
      <small id={`${name}-error`} className="field-error">
        {fields[name].join(' ')}
      </small>
    ) : null;
  return (
    <section className="auth-card panel">
      <p className="eyebrow">KHÔNG NGỪNG HỌC HỎI</p>
      <h1>{register ? 'Bắt đầu hành trình mới' : 'Chào mừng trở lại'}</h1>
      <p className="muted">
        {register
          ? 'Một tài khoản để học tập và chia sẻ điều bạn biết.'
          : 'Tiếp tục học tập, hoặc chia sẻ bài học tiếp theo của bạn.'}
      </p>
      <form onSubmit={submit} noValidate className="form-stack">
        {register && (
          <div>
            <label htmlFor="auth-name">Tên hiển thị</label>
            <input
              id="auth-name"
              name="name"
              autoComplete="name"
              maxLength={100}
              required
              aria-invalid={!!fields.name}
              aria-describedby={fields.name ? 'name-error' : undefined}
              disabled={pending}
            />
            {fieldError('name')}
          </div>
        )}
        <div>
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-invalid={!!fields.email}
            aria-describedby={fields.email ? 'email-error' : undefined}
            disabled={pending}
          />
          {fieldError('email')}
        </div>
        <div>
          <label htmlFor="auth-password">Mật khẩu</label>
          <input
            id="auth-password"
            name="password"
            type="password"
            autoComplete={register ? 'new-password' : 'current-password'}
            minLength={register ? 10 : 1}
            maxLength={128}
            required
            aria-invalid={!!fields.password}
            aria-describedby={
              fields.password ? 'password-error' : register ? 'password-hint' : undefined
            }
            disabled={pending}
          />
          {fieldError('password')}
          {register && (
            <small id="password-hint" className="muted">
              Từ 10 đến 128 ký tự. Không dùng lại mật khẩu ở nơi khác.
            </small>
          )}
        </div>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Đang xử lý…' : register ? 'Tạo tài khoản' : 'Đăng nhập'}
        </button>
      </form>
      <p className="auth-switch">
        {register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
        <Link
          href={`/${register ? 'login' : 'register'}?returnTo=${encodeURIComponent(destination)}`}
        >
          {register ? 'Đăng nhập' : 'Đăng ký miễn phí'}
        </Link>
      </p>
      <p className="small muted">Phiên đăng nhập có thời hạn 15 phút. Không cần thẻ thanh toán.</p>
    </section>
  );
}
