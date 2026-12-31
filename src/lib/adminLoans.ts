import { BOOK_COPY_STATUS_STYLE } from '@/lib/bookCopy';
import type { LoanStatus } from '@/lib/loanPeriod';
import { loanDay } from '@/lib/mypage';

export const STATUS_STYLE: Record<string, string> = {
  대여중: BOOK_COPY_STATUS_STYLE.대여중,
  연체중: 'bg-red-100 text-red-800',
  반납완료: 'bg-blue-100 text-blue-800',
};

export interface LoanInfo {
  id: number;
  loanedAt: string;
  dueAt: string;
  memo: string | null;
}

export interface LoanRow extends LoanInfo {
  title: string;
  regNo: string;
  borrowerId: number | null;
  borrowerName: string;
  returnedAt: string | null;
}

export function todayString() {
  return loanDay(new Date().toISOString());
}

export async function fetchLoanPage(
  params: URLSearchParams,
  signal: AbortSignal,
) {
  const res = await fetch('/api/admin/loans?' + params, { signal });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? '목록 조회에 실패했습니다.');
  return body as {
    loans: LoanRow[];
    statusCounts: Record<LoanStatus, number>;
    page: number;
    pages: number;
  };
}

export function loanStatus(loan: LoanRow, today: string) {
  if (loan.returnedAt) return '반납완료';
  return loan.dueAt && loan.dueAt < today ? '연체중' : '대여중';
}
