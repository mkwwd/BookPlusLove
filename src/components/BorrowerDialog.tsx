'use client';

import { useState, type ReactNode } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';

import MemberProfileForm, { type Member } from '@/components/MemberProfileForm';
import Modal from '@/components/Modal';
import {
  fetchLoanPage,
  loanStatus,
  STATUS_STYLE,
  todayString,
} from '@/lib/adminLoans';
import { loanStatuses, type LoanStatus } from '@/lib/loanPeriod';
import { loanDay } from '@/lib/mypage';

export default function BorrowerDialog({
  borrower,
  memberDetails,
  initialTab = 'loans',
  onClose,
}: {
  borrower: { id: number; name: string };
  memberDetails?: ReactNode;
  initialTab?: 'loans' | 'profile';
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(initialTab === 'profile');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<LoanStatus>('all');
  const memberId = String(borrower.id);
  const profile = useQuery({
    queryKey: ['admin-members', borrower.id],
    enabled: editing && !memberDetails,
    queryFn: async ({ signal }) => {
      const res = await fetch('/api/admin/members?memberId=' + memberId, {
        signal,
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '회원 조회에 실패했습니다.');
      const member = (body.members as Member[]).find(
        (row) => row.id === borrower.id,
      );
      if (!member) throw new Error('회원 정보를 찾을 수 없습니다.');
      return member;
    },
  });
  const history = useQuery({
    queryKey: ['admin-loans', 'member', borrower.id, status, page],
    enabled: !editing,
    queryFn: ({ signal }) =>
      fetchLoanPage(
        new URLSearchParams({ memberId, status, page: String(page) }),
        signal,
      ),
  });
  const current = editing ? (memberDetails ? null : profile) : history;
  const today = todayString();
  const data = history.data;
  return (
    <Modal
      nativeDialog
      title={borrower.name + ' 님'}
      onClose={onClose}
      footer={
        !editing &&
        data &&
        data.pages > 1 && (
          <nav
            aria-label="회원 대출 내역 페이지"
            className="flex items-center gap-4 text-amber-950">
            <button
              type="button"
              disabled={data.page <= 1}
              className="disabled:opacity-40"
              onClick={() => setPage(data.page - 1)}>
              이전
            </button>
            <span>
              {data.page} / {data.pages}
            </span>
            <button
              type="button"
              disabled={data.page >= data.pages}
              className="disabled:opacity-40"
              onClick={() => setPage(data.page + 1)}>
              다음
            </button>
          </nav>
        )
      }>
      <div className="mb-5 flex gap-4 border-b border-amber-900/15">
        {['대출 내역', memberDetails ? '회원정보' : '회원정보 수정'].map(
          (label, index) => (
            <button
              key={label}
              type="button"
              aria-pressed={editing === (index === 1)}
              onClick={() => setEditing(index === 1)}
              className="border-b-2 border-transparent px-2 pb-3 font-medium text-amber-800 aria-pressed:border-red-900 aria-pressed:text-red-900">
              {label}
            </button>
          ),
        )}
      </div>
      {current?.isLoading && <p role="status">불러오는 중...</p>}
      {current?.error && (
        <p role="alert" className="text-red-800">
          {current.error.message}{' '}
          <button
            type="button"
            className="underline"
            onClick={() => void current.refetch()}>
            다시 시도
          </button>
        </p>
      )}
      <div hidden={!editing}>
        {memberDetails ??
          (profile.data && (
            <MemberProfileForm
              member={profile.data}
              onClose={onClose}
              onChanged={() => {
                for (const key of [
                  'admin-members',
                  'admin-loans',
                  'borrower-search',
                ]) {
                  void client.invalidateQueries({ queryKey: [key] });
                }
              }}
            />
          ))}
      </div>
      {!editing && data && (
        <>
          <div className="flex flex-wrap gap-2">
            {loanStatuses.map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={status === key}
                onClick={() => {
                  setStatus(key);
                  setPage(1);
                }}
                className="rounded-full border border-amber-900/15 px-3 py-1.5 text-sm text-amber-950 aria-pressed:bg-red-900 aria-pressed:text-white">
                {key === 'all' ? '전체' : key} {data.statusCounts[key]}
              </button>
            ))}
          </div>
          {!data.loans.length && (
            <p className="py-8 text-center text-amber-800">
              대출 기록이 없습니다.
            </p>
          )}
          <ul className="divide-y divide-amber-900/10">
            {data.loans.map((loan) => {
              const state = loanStatus(loan, today);
              return (
                <li key={loan.id} className="space-y-1 py-4 text-amber-950">
                  <div className="flex items-start justify-between gap-3">
                    <strong className="wrap-anywhere">{loan.title}</strong>
                    <span
                      className={`shrink-0 rounded px-2 py-1 text-sm ${STATUS_STYLE[state]}`}>
                      {state}
                    </span>
                  </div>
                  <p className="text-sm text-amber-800">
                    {loan.regNo} · 대출일 {loanDay(loan.loanedAt)} ·{' '}
                    {loan.returnedAt
                      ? '반납일 ' + loanDay(loan.returnedAt)
                      : '반납예정일 ' + loan.dueAt}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Modal>
  );
}
