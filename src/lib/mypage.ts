export const MEMBER_PAGE_SIZE = 12;
export type MemberList<T> = { items: T[]; total: number; next: number | null };

export type MemberBook = {
  id: number;
  title: string;
  author: string | null;
  coverUrl: string | null;
};

export type MemberLoan = {
  id: number;
  book: MemberBook | null;
  regNo: string | null;
  loanedAt: string;
  dueAt: string | null;
  returnedAt: string | null;
};

export type MemberDonation = {
  copyId: number;
  regNo: string;
  book: Pick<MemberBook, 'id' | 'title' | 'author'> | null;
};

export type ReturnedBook = {
  key: string;
  book: MemberBook | null;
  records: Pick<MemberLoan, 'id' | 'loanedAt' | 'returnedAt'>[];
};

export type MemberProfile = {
  name: string;
  userId: string;
  email: string | null;
  phone: string;
  parishId: number | null;
  parishName: string | null;
};

export type ParishOption = { id: number; name: string };

const koreanDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function loanDay(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : koreanDay.format(date);
}

export function loanStatus(dueAt: string | null, today: string) {
  const due = dueAt ? loanDay(dueAt) : '';
  if (!due) return '대출 중';
  const days = (Date.parse(due) - Date.parse(today)) / 86_400_000;
  if (days < 0) return '연체';
  if (days === 0) return '오늘 반납';
  if (days <= 3) return '반납 임박';
  return '대출 중';
}

export function organizeLoans(loans: MemberLoan[]) {
  const active = loans
    .filter((loan) => !loan.returnedAt)
    .sort((a, b) =>
      (a.dueAt ? loanDay(a.dueAt) : '9999').localeCompare(
        b.dueAt ? loanDay(b.dueAt) : '9999',
      ),
    );
  const returned = loans.filter((loan) => loan.returnedAt);
  returned.sort(
    (a, b) =>
      Date.parse(b.returnedAt!) - Date.parse(a.returnedAt!) || b.id - a.id,
  );

  const grouped = new Map<string, ReturnedBook>();
  for (const loan of returned) {
    const key = loan.book ? `book-${loan.book.id}` : `loan-${loan.id}`;
    const group = grouped.get(key);
    if (group) group.records.push(loan);
    else grouped.set(key, { key, book: loan.book, records: [loan] });
  }
  return { active, history: [...grouped.values()] };
}
