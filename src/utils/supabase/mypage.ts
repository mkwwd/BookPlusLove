import { isSyntheticEmail } from '@/lib/email';
import {
  MEMBER_PAGE_SIZE,
  organizeLoans,
  type MemberBook,
  type MemberDonation,
  type MemberLoan,
  type MemberProfile,
  type ParishOption,
} from '@/lib/mypage';
import { supabaseServer } from '@/utils/supabase/server';
import { createSessionClient } from '@/utils/supabase/session';

type MemberRow = {
  id: number;
  name: string;
  user_id: string;
  email: string;
  phone: string | null;
  parish_id: number | null;
  parishes: Relation<{ parishname: string }>;
};

type BookRow = {
  id: number;
  title: string;
  author: string | null;
  cover_url: string | null;
};

type Relation<T> = T | T[] | null;
type LoanRow = {
  id: number;
  loaned_at: string;
  due_at: string | null;
  returned_at: string | null;
  book_copies: Relation<{ reg_no: string; books: Relation<BookRow> }>;
};

function related<T>(value: Relation<T>) {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function toMemberBook(books: Relation<BookRow>): MemberDonation['book'] {
  const book = related(books);
  return book ? toBook(book) : null;
}

function toBook(row: BookRow): MemberBook {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    coverUrl: row.cover_url,
  };
}

export async function currentMember() {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return null;
  const { data, error } = await supabaseServer
    .from('users')
    .select('id, name, user_id, email, phone, parish_id, parishes(parishname)')
    .eq('email', user.email.toLowerCase())
    .maybeSingle<MemberRow>();
  if (error) throw error;
  return data;
}

const PAGE_SIZE = 250;

async function readAll<T>(
  readPage: (
    from: number,
    to: number,
  ) => PromiseLike<{
    data: T[] | null;
    error: unknown;
  }>,
) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await readPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

function toLoan(row: LoanRow): MemberLoan {
  const copy = related(row.book_copies);
  const book = related(copy?.books ?? null);
  return {
    id: row.id,
    book: book ? toBook(book) : null,
    regNo: copy?.reg_no ?? null,
    loanedAt: row.loaned_at,
    dueAt: row.due_at,
    returnedAt: row.returned_at,
  };
}

export async function activeLoans(memberId: number): Promise<MemberLoan[]> {
  const rows = await readAll((from, to) =>
    supabaseServer
      .from('loans')
      .select(
        'id, loaned_at, due_at, returned_at, book_copies(reg_no, books(id, title, author, cover_url))',
      )
      .eq('user_id', memberId)
      .is('returned_at', null)
      .order('id', { ascending: false })
      .range(from, to)
      .returns<LoanRow[]>(),
  );
  return rows.map(toLoan);
}

function pageResult<T>(items: T[], count: number | null, offset: number) {
  const total = count ?? 0;
  const next = offset + MEMBER_PAGE_SIZE;
  return { items, total, next: next < total ? next : null };
}

export async function memberHistory(memberId: number, offset: number) {
  const { data, error, count } = await supabaseServer
    .from('loans')
    .select(
      'id, loaned_at, due_at, returned_at, book_copies(reg_no, books(id, title, author, cover_url))',
      { count: 'exact' },
    )
    .eq('user_id', memberId)
    .not('returned_at', 'is', null)
    .order('returned_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + MEMBER_PAGE_SIZE - 1)
    .returns<LoanRow[]>();
  if (error) throw error;
  const { history } = organizeLoans(data.map(toLoan));
  const ids = history.flatMap((item) => (item.book ? [item.book.id] : []));
  // Keep repeat loans across copies/pages together without fetching other covers.
  if (ids.length && (count ?? 0) > MEMBER_PAGE_SIZE) {
    const dates = await readAll((from, to) =>
      supabaseServer
        .from('loans')
        .select('id, loaned_at, returned_at, book_copies!inner(book_id)')
        .eq('user_id', memberId)
        .not('returned_at', 'is', null)
        .in('book_copies.book_id', ids)
        .order('returned_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
        .returns<
          {
            id: number;
            loaned_at: string;
            returned_at: string;
            book_copies: Relation<{ book_id: number }>;
          }[]
        >(),
    );
    for (const item of history) {
      if (!item.book) continue;
      const records = dates.filter(
        (row) => related(row.book_copies)?.book_id === item.book?.id,
      );
      if (records.length)
        item.records = records.map((row) => ({
          id: row.id,
          loanedAt: row.loaned_at,
          returnedAt: row.returned_at,
        }));
    }
  }
  return pageResult(history, count, offset);
}

export async function memberFavorites(memberId: number, offset: number) {
  const { data, count, error } = await supabaseServer
    .from('book_favorites')
    .select('books(id, title, author, cover_url)', { count: 'exact' })
    .eq('user_id', memberId)
    .order('created_at', { ascending: false })
    .order('book_id', { ascending: false })
    .range(offset, offset + MEMBER_PAGE_SIZE - 1)
    .returns<{ books: Relation<BookRow> }[]>();
  if (error) throw error;
  return pageResult(
    data.flatMap(({ books }) => {
      const book = related(books);
      return book ? [toBook(book)] : [];
    }),
    count,
    offset,
  );
}

export async function memberDonations(memberId: number, offset: number) {
  const { data, count, error } = await supabaseServer
    .from('book_copies')
    .select('id, reg_no, books(id, title, author, cover_url)', {
      count: 'exact',
    })
    .eq('donor_user_id', memberId)
    .order('id', { ascending: false })
    .range(offset, offset + MEMBER_PAGE_SIZE - 1)
    .returns<
      {
        id: number;
        reg_no: string;
        books: Relation<BookRow>;
      }[]
    >();
  if (error) throw error;
  return pageResult(
    data.map(({ id, reg_no, books }) => ({
      copyId: id,
      regNo: reg_no,
      book: toMemberBook(books),
    })),
    count,
    offset,
  );
}

export async function memberParishes(
  parishId: number | null,
): Promise<ParishOption[]> {
  const query = supabaseServer.from('parishes').select('id, parishname');
  const { data, error } = await (
    parishId === null
      ? query.eq('is_verified', true)
      : query.or(`is_verified.eq.true,id.eq.${parishId}`)
  ).order('parishname');
  if (error) throw error;
  return (data ?? []).map(({ id, parishname }) => ({ id, name: parishname }));
}

export function visibleMemberProfile(member: MemberRow): MemberProfile {
  return {
    name: member.name,
    userId: member.user_id,
    email: isSyntheticEmail(member.email) ? null : member.email,
    phone: member.phone ?? '',
    parishId: member.parish_id,
    parishName: related(member.parishes)?.parishname ?? null,
  };
}
