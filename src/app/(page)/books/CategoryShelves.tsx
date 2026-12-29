import { randomInt } from 'node:crypto';

import { supabaseServer } from '@/utils/supabase/server';

import CategoryDisplay from './CategoryDisplay';

type Group = { code: string; items: { code: string }[] };

async function readShelf(codes: string[]) {
  const rows: { id: number; count: number }[] = [];
  // Count loans across every copy without fetching member or loan details.
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabaseServer
      .from('books')
      .select('id,book_copies!inner(loans(count))')
      .in('category_code', codes)
      .order('created_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: false })
      .range(offset, offset + 999);
    if (error) {
      console.error('Category shelf', error.code);
      return null;
    }
    for (const row of data)
      rows.push({
        id: row.id,
        count: row.book_copies.reduce(
          (total, copy) => total + (copy.loans[0]?.count ?? 0),
          0,
        ),
      });
    if (data.length < 1000) return rows;
  }
}

export default async function CategoryShelves({ group }: { group: Group }) {
  const rows = await readShelf(group.items.map((i) => i.code));
  if (!rows) return <p role="alert">분야별 도서를 불러오지 못했습니다.</p>;
  if (!rows.length) return <p>이 분야에 등록된 소장 도서가 없습니다.</p>;
  const latest = rows.slice(0, 5);
  const popular = rows
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const pool = rows.slice();
  const choice = Array.from(
    { length: Math.min(5, pool.length) },
    () => pool.splice(randomInt(pool.length), 1)[0],
  );
  const ids = [
    ...new Set([...choice, ...latest, ...popular].map((item) => item.id)),
  ];
  const { data, error } = await supabaseServer
    .from('books')
    .select('id,title,author,publisher,description,coverUrl:cover_url')
    .in('id', ids);
  if (error) return <p role="alert">도서 정보를 불러오지 못했습니다.</p>;
  const books = new Map(data.map((book) => [book.id, book]));
  const resolve = (list: typeof rows) =>
    list.flatMap(({ id, count }) => {
      const book = books.get(id);
      return book ? [{ ...book, count }] : [];
    });
  return (
    <CategoryDisplay
      group={group.code}
      choice={resolve(choice)}
      latest={resolve(latest)}
      popular={resolve(popular)}
    />
  );
}
