export const loanDates = {
  loaned_at: '대출일',
  due_at: '반납예정일',
  returned_at: '반납일',
};

export type LoanDate = keyof typeof loanDates;
export const loanStatuses = ['all', '대여중', '연체중', '반납완료'] as const;
export type LoanStatus = (typeof loanStatuses)[number];
export const LOANS_PER_PAGE = 50;

export function shiftDay(day: string, days: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split('T')[0];
}

function validDay(value: string) {
  return (
    /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    shiftDay(value, 0) === value
  );
}

export function loanPeriod(params: URLSearchParams) {
  const date = params.get('date') ?? 'loaned_at';
  const start = params.get('start') || '';
  const end = params.get('end') || '';
  if (
    !Object.hasOwn(loanDates, date) ||
    (start && !validDay(start)) ||
    (end && !validDay(end)) ||
    (start && end && start > end)
  )
    return null;

  // due_at is a date; the other two columns are timestamps. End before the next midnight.
  const boundary = (day: string) =>
    date === 'due_at' ? day : day + 'T00:00:00+09:00';
  return {
    column: date as LoanDate,
    from: start && boundary(start),
    until: end && boundary(shiftDay(end, 1)),
  };
}
