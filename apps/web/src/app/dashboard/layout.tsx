import type { Metadata } from 'next';
import { AuthGate } from '@/components/auth-gate';
export const metadata: Metadata = { title: 'Góc của tôi', robots: { index: false, follow: false } };
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <AuthGate>{children}</AuthGate>;
}
