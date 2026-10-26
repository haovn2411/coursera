import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';
export const metadata: Metadata = { title: 'Tạo tài khoản' };
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const params = await searchParams;
  return (
    <div className="auth-page">
      <AuthForm
        mode="register"
        returnTo={typeof params.returnTo === 'string' ? params.returnTo : undefined}
      />
    </div>
  );
}
