import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import MemberPage from '@/components/MemberPage';
import { loanDay, organizeLoans } from '@/lib/mypage';
import {
  currentMember,
  activeLoans,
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
  const active = await activeLoans(member.id).catch(() => null);
  return (
    <MemberPage
      key={`${member.user_id}-${initialTab}`}
      profile={visibleMemberProfile(member)}
      active={active ? organizeLoans(active).active : null}
      today={loanDay(new Date().toISOString())}
      initialTab={initialTab}
    />
  );
}
