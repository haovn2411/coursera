import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';
export const metadata: Metadata = { title: 'Đăng nhập' };
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const params = await searchParams;
  return (
    <div className="auth-page">
      <AuthForm
        mode="login"
        returnTo={typeof params.returnTo === 'string' ? params.returnTo : undefined}
      />
    </div>
  );
}
