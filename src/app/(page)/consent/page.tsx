import { redirect } from 'next/navigation';

import { memberConsent } from '@/utils/supabase/consent';
import { createSessionClient } from '@/utils/supabase/session';

import ConsentReview from './ConsentReview';

export default async function ConsentPage() {
  const client = await createSessionClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user?.email) redirect('/login');
  const status = await memberConsent(user.email);
  if (status?.agreed) redirect('/');
  return (
    <main className="page-bg min-h-screen px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-2xl rounded-lg border border-amber-900/20 bg-white/70 p-6 shadow-sm sm:p-8">
        <ConsentReview hasSensitiveInfo={status?.hasSensitiveInfo} />
      </div>
    </main>
  );
}
