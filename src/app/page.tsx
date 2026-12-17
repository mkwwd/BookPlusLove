import { Suspense } from 'react';

import { getImageProps } from 'next/image';
import { connection } from 'next/server';

import {
  BookCard,
  BookCardPlaceholder,
  type BookCardData,
} from '@/components/BookCard';
import HeroSectionContent from '@/components/HeroSectionContent';
import { supabaseServer } from '@/utils/supabase/server';

const SECTION_SIZE = 6;

async function getHomeBooks(
  section: 'recommended' | 'new',
): Promise<BookCardData[]> {
  // Only require a matching copy; cards don't need a list of copy IDs.
  const query = supabaseServer
    .from('books')
    .select('id, title, author, coverUrl:cover_url, book_copies!inner()');
  if (section === 'recommended') query.eq('is_recommended', true);

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(SECTION_SIZE);

  if (error) console.error('Home book query failed', section, error.code);
  return data ?? [];
}

function HeroBackground() {
  const common = {
    alt: '',
    fill: true,
    sizes: '100vw',
    loading: 'eager' as const,
  };
  const { props: mobile } = getImageProps({
    ...common,
    src: '/image/book6.png',
  });
  const { props: desktop } = getImageProps({
    ...common,
    src: '/image/book5.png',
  });
  return (
    <picture className="fixed inset-0 -z-10 bg-stone-800">
      <source
        media="(min-width: 48rem)"
        sizes={desktop.sizes}
        srcSet={desktop.srcSet}
      />
      <img
        {...mobile}
        alt=""
        fetchPriority="high"
        className="object-cover object-center"
      />
    </picture>
  );
}

async function HomeShelf({ section }: { section: 'recommended' | 'new' }) {
  await connection();
  const books = await getHomeBooks(section);
  return (
    <BookSection
      title={section === 'recommended' ? '추천 도서' : '신규 도서'}
      books={books}
    />
  );
}

function BookSection({
  title,
  books,
}: {
  title: string;
  books?: BookCardData[];
}) {
  const placeholderCount = Math.max(0, SECTION_SIZE - (books?.length ?? 0));

  return (
    <div className="rounded-lg border border-amber-900/10 bg-[#fffdfa]/70 p-6 shadow-xl backdrop-blur-md transition-all">
      <h2 className="mt-5 mb-10 text-center font-serif text-4xl font-bold text-amber-950">
        {title}
      </h2>
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
        {books?.map((book) => (
          <BookCard key={book.id} book={book} />
        ))}
        {Array.from({ length: placeholderCount }).map((_, i) =>
          books ? (
            <BookCardPlaceholder key={i} />
          ) : (
            <div
              key={i}
              aria-hidden="true"
              className="mx-auto w-full max-w-40 motion-safe:animate-pulse">
              <div className="aspect-[5/6] rounded bg-amber-950/10" />
              <div className="mt-4 h-5 rounded bg-amber-950/10" />
              <div className="mx-auto mt-3 mb-6 h-5 w-2/3 rounded bg-amber-950/10" />
            </div>
          ),
        )}
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="min-h-screen">
      <HeroBackground />
      <section className="flex min-h-[560px] items-center justify-center">
        <HeroSectionContent
          firstPart="깊이 있는 독서 "
          secondPart="믿음의 시작이 되는 공간"
          subText="◈ 찾고 싶은 도서를 빠르게 검색해보세요 ◈"
          placeholder="책 제목이나 저자를 입력해주세요"
        />
      </section>

      <section className="mx-auto max-w-screen-2xl px-4 py-15 pb-12 sm:px-8 lg:px-12">
        <div className="grid gap-8 md:grid-cols-2">
          <Suspense fallback={<BookSection title="추천 도서" />}>
            <HomeShelf section="recommended" />
          </Suspense>
          <Suspense fallback={<BookSection title="신규 도서" />}>
            <HomeShelf section="new" />
          </Suspense>
        </div>
      </section>
    </div>
  );
}
