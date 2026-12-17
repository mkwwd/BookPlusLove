import { redirect } from 'next/navigation';
import { connection } from 'next/server';

import { pageAccess } from '@/utils/supabase/admin';

import AdminNav from './AdminNav';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection();

  const access = await pageAccess();
  if (!access) redirect('/login');
  if (!access.agreed) redirect('/consent');
  if (!access.isAdmin) {
    redirect('/');
  }

  return (
    <div className="page-bg min-h-screen">
      <AdminNav />
      <main className="mx-auto max-w-screen-2xl px-4 py-8 sm:px-8 lg:px-12">
        {children}
      </main>
    </div>
  );
}
