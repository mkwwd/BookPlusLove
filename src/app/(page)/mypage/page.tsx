import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import MemberPage from '@/components/MemberPage';
import { loanDay, organizeLoans } from '@/lib/mypage';
import {
  currentMember,
  memberDonations,
  memberFavorites,
  memberLoans,
  memberParishes,
  visibleMemberProfile,
} from '@/utils/supabase/mypage';

export const metadata: Metadata = { title: '마이페이지 | 책더하기사랑도서관' };

export default async function MyPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const member = await currentMember();
  if (!member) redirect('/login');
  const { view } = await searchParams;
  const initialTab =
    view === 'history' || view === 'favorites' || view === 'donations'
      ? view
      : 'active';
  const [loans, favorites, parishes, donations] = await Promise.allSettled([
    memberLoans(member.id),
    memberFavorites(member.id),
    memberParishes(member.parish_id),
    memberDonations(member.id),
  ]);
  const organized =
    loans.status === 'fulfilled' ? organizeLoans(loans.value) : null;
  return (
    <MemberPage
      key={initialTab}
      profile={visibleMemberProfile(member)}
      active={organized?.active ?? null}
      history={organized?.history ?? null}
      favorites={favorites.status === 'fulfilled' ? favorites.value : null}
      donations={donations.status === 'fulfilled' ? donations.value : null}
      parishes={parishes.status === 'fulfilled' ? parishes.value : null}
      today={loanDay(new Date().toISOString())}
      initialTab={initialTab}
    />
  );
}
