import { isSyntheticEmail } from '@/lib/email';
import {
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
    .select('id, name, user_id, email, phone, parish_id')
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

export async function memberLoans(memberId: number): Promise<MemberLoan[]> {
  const rows = await readAll((from, to) =>
    supabaseServer
      .from('loans')
      .select(
        'id, loaned_at, due_at, returned_at, book_copies(reg_no, books(id, title, author, cover_url))',
      )
      .eq('user_id', memberId)
      .order('id', { ascending: false })
      .range(from, to)
      .returns<LoanRow[]>(),
  );
  return rows.map((row) => {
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
  });
}

export async function memberFavorites(memberId: number): Promise<MemberBook[]> {
  const rows = await readAll((from, to) =>
    supabaseServer
      .from('book_favorites')
      .select('books(id, title, author, cover_url)')
      .eq('user_id', memberId)
      .order('created_at', { ascending: false })
      .order('book_id', { ascending: false })
      .range(from, to)
      .returns<{ books: Relation<BookRow> }[]>(),
  );
  return rows.flatMap(({ books }) => {
    const book = related(books);
    return book ? [toBook(book)] : [];
  });
}

export async function memberDonations(
  memberId: number,
): Promise<MemberDonation[]> {
  const rows = await readAll((from, to) =>
    supabaseServer
      .from('book_copies')
      .select('id, reg_no, books(id, title, author)')
      .eq('donor_user_id', memberId)
      .order('id', { ascending: false })
      .range(from, to)
      .returns<
        {
          id: number;
          reg_no: string;
          books: Relation<NonNullable<MemberDonation['book']>>;
        }[]
      >(),
  );
  return rows.map(({ id, reg_no, books }) => ({
    copyId: id,
    regNo: reg_no,
    book: related(books),
  }));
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
  };
}
