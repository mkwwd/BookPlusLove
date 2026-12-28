import { BookPlus, BookText, Handshake, Megaphone, Users } from 'lucide-react';
import Link from 'next/link';

import { recentRegistrationStart } from '@/lib/bookCopy';
import { loanDay } from '@/lib/mypage';
import { supabaseServer } from '@/utils/supabase/server';

async function getStats() {
  const weekAgo = recentRegistrationStart();
  const today = loanDay(new Date().toISOString());
  const openLoans = () =>
    supabaseServer
      .from('loans')
      .select('id', { count: 'exact', head: true })
      .is('returned_at', null);

  const [
    { count: totalMembers },
    { count: totalBooks },
    { count: onLoan },
    { count: overdue },
    { count: newThisWeek },
  ] = await Promise.all([
    supabaseServer.from('users').select('*', { count: 'exact', head: true }),
    supabaseServer
      .from('book_copies')
      .select('*', { count: 'exact', head: true }),
    openLoans().or('due_at.is.null,due_at.gte.' + today),
    openLoans().lt('due_at', today),
    supabaseServer
      .from('book_copies')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', weekAgo),
  ]);

  return {
    totalMembers: totalMembers ?? 0,
    totalBooks: totalBooks ?? 0,
    onLoan: onLoan ?? 0,
    overdue: overdue ?? 0,
    newThisWeek: newThisWeek ?? 0,
  };
}

const QUICK_LINKS = [
  {
    href: '/admin/members',
    label: '회원 관리',
    description: '회원 정보를 조회하고 관리합니다',
    icon: Users,
  },
  {
    href: '/admin/books',
    label: '도서 등록',
    description: '새로 들어온 도서를 등록합니다',
    icon: BookPlus,
  },
  {
    href: '/admin/loans',
    label: '대출/대여 관리',
    description: '도서 대출 현황을 확인하고 반납을 처리합니다',
    icon: Handshake,
  },
  {
    href: '/admin/notices',
    label: '공지사항 관리',
    description: '공지사항을 등록하고 공개 여부를 관리합니다',
    icon: Megaphone,
  },
];

export default async function AdminDashboardPage() {
  const stats = await getStats();

  const STATS = [
    {
      label: '전체 회원',
      value: `${stats.totalMembers}명`,
      icon: Users,
      href: '/admin/members',
    },
    {
      label: '전체 도서',
      value: `${stats.totalBooks}권`,
      icon: BookText,
      href: '/admin/books',
    },
    {
      label: '대출 중',
      value: `${stats.onLoan}건`,
      icon: Handshake,
      href: '/admin/loans?status=대여중#loan-list',
      overdue: stats.overdue,
    },
    {
      label: '이번 주 신규 등록',
      href: '/admin/books?view=recent',
      value: `${stats.newThisWeek}권`,
      icon: BookPlus,
    },
  ];

  return (
    <div className="space-y-8">
      <h2 className="font-serif text-3xl text-amber-950">대시보드</h2>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STATS.map(({ label, value, icon: Icon, href, overdue }) => (
          <Link
            key={label}
            href={href}
            className="hover:bg-petal-50 relative rounded-lg border border-amber-900/20 bg-white/40 p-4 shadow-sm backdrop-blur-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 sm:p-5">
            <Icon className="h-5 w-5 text-red-900" />
            <p className="mt-3 text-base text-amber-800">{label}</p>
            <p className="mt-1 text-2xl font-medium text-amber-950">{value}</p>
            {overdue ? (
              <span className="absolute top-3 right-2 rounded bg-red-100 px-2 py-1 text-xs font-medium text-red-800 sm:top-4 sm:right-5 sm:text-sm">
                연체 {overdue}건
              </span>
            ) : null}
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-4">
        {QUICK_LINKS.map(({ href, label, description, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="hover:bg-petal-50 rounded-lg border border-amber-900/20 bg-white/40 p-6 shadow-sm backdrop-blur-sm transition">
            <Icon className="h-6 w-6 text-red-900" />
            <p className="mt-3 text-lg font-medium text-amber-950">{label}</p>
            <p className="mt-1 text-base text-amber-800">{description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
