'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ApiError, safeReturnTo } from '@/lib/api';
import type { PublicUser } from '@/lib/types';
import { useResource } from '@/lib/use-resource';
import { ErrorState, Loading } from './feedback';

const CurrentUser = createContext<PublicUser | null>(null);
export function useCurrentUser() {
  return useContext(CurrentUser);
}

export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const auth = useResource<PublicUser>('/auth/me', pathname);
  const unauthorized = auth.error instanceof ApiError && auth.error.status === 401;
  useEffect(() => {
    if (unauthorized)
      router.replace(`/login?returnTo=${encodeURIComponent(safeReturnTo(pathname))}`);
  }, [unauthorized, pathname, router]);
  if (auth.loading || unauthorized) return <Loading>Đang kiểm tra phiên đăng nhập…</Loading>;
  if (auth.error) return <ErrorState error={auth.error} retry={auth.reload} />;
  return auth.data ? (
    <CurrentUser.Provider value={auth.data}>{children}</CurrentUser.Provider>
  ) : null;
}
