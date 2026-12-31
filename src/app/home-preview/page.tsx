import { redirect } from 'next/navigation';

export default async function PreviousHome({
  searchParams,
}: {
  searchParams: Promise<{ book?: string | string[] }>;
}) {
  const { book } = await searchParams;
  redirect(
    typeof book === 'string' && /^(recommended|new-books)-\d+$/.test(book)
      ? '/?book=' + book
      : '/',
  );
}
