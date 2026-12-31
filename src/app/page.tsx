import { cache, Suspense } from 'react';

import { ArrowRight, Pin } from 'lucide-react';
import Link from 'next/link';
import { connection } from 'next/server';

import { favoriteBookIds } from '@/components/BookFavorite';
import { HomeBookDialog } from '@/components/CatalogDialog';
import { detailFields, toBookDetail } from '@/lib/bookDetail';
import { formatNoticeDate } from '@/lib/notices';
import { pageAccess } from '@/utils/supabase/admin';
import { supabaseServer } from '@/utils/supabase/server';

import BookShelf from './_home/BookShelf';
import DailyReading from './_home/DailyReading';
import styles from './_home/home.module.css';
import LibraryHero from './_home/LibraryHero';
import { seoulDay } from './_home/sentences';

const fields = `${detailFields},book_copies!inner(id,status,reg_no)` as const;
const getAccess = cache(pageAccess);

async function Books({ recommendationDay }: { recommendationDay?: number }) {
  const recommended = recommendationDay !== undefined;
  const query = supabaseServer.from('books').select(fields);
  if (recommended) query.eq('is_recommended', true);
  let { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(6);

  // Rotate a daily selection of illustrated titles when there are no staff picks.
  if (recommended && !error && !data?.length) {
    const pool = await supabaseServer
      .from('books')
      .select('id,book_copies!inner()')
      .not('cover_url', 'is', null)
      .order('id')
      .limit(120);
    const ids = pool.data ?? [];
    const pick = supabaseServer.from('books').select(fields).order('id');
    if (ids.length) {
      // Space picks across the pool so consecutive volumes don't fill the row.
      const count = Math.min(6, ids.length);
      const picks = Array.from(
        { length: count },
        (_, i) =>
          ids[
            (recommendationDay + Math.floor((i * ids.length) / count)) %
              ids.length
          ].id,
      );
      pick.in('id', picks);
    }
    ({ data, error } = await pick.limit(6));
  }

  if (error)
    return <p>도서를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>;
  if (!data?.length) return <p>아직 등록된 도서가 없습니다.</p>;
  const access = await getAccess();
  const favorites = await favoriteBookIds(
    data.map((book) => book.id),
    access?.agreed ? access.memberId : undefined,
  );
  return (
    <BookShelf
      books={data.map(toBookDetail)}
      recommended={recommended}
      favorites={favorites}
      canEdit={access?.agreed && access.isAdmin}
    />
  );
}

async function Notices() {
  await connection();
  const { data, error } = await supabaseServer
    .from('notices')
    .select('id, title, is_pinned, published_at')
    .eq('is_published', true)
    .order('is_pinned', { ascending: false })
    .order('published_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(4);
  if (error)
    return <p>공지사항을 불러오지 못했습니다. 전체보기에서 확인해 주세요.</p>;
  if (!data.length) return <p>아직 등록된 공지사항이 없습니다.</p>;
  return (
    <ul className={styles.notices}>
      {data.map(({ id, title, is_pinned, published_at }) => (
        <li key={id}>
          <Link href={`/notices/${id}`}>
            {is_pinned && <Pin size={18} aria-label="고정 공지" />}
            <span>{title}</span>
            <time dateTime={published_at ?? undefined}>
              {formatNoticeDate(published_at)}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function requestDay() {
  await connection();
  return seoulDay(Date.now());
}

export default async function Home() {
  const day = await requestDay();
  return (
    <main className={styles.home}>
      <LibraryHero />
      <Suspense fallback={null}>
        <HomeBookDialog />
      </Suspense>
      <div className={styles.collection}>
        <div className={styles.shelves}>
          <section id="recommended">
            <Suspense fallback={<p>추천 도서를 불러오는 중입니다.</p>}>
              <Books recommendationDay={day} />
            </Suspense>
          </section>
          <section id="new-books">
            <Suspense fallback={<p>신규 도서를 불러오는 중입니다.</p>}>
              <Books />
            </Suspense>
          </section>
          <DailyReading />
        </div>
        <section id="notices" className={styles.noticePage}>
          <div className={styles.noticeHeading}>
            <h2>공지사항</h2>
            <Link href="/notices">
              전체보기 <ArrowRight size={17} />
            </Link>
          </div>
          <Suspense fallback={<p>공지사항을 불러오는 중입니다.</p>}>
            <Notices />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
