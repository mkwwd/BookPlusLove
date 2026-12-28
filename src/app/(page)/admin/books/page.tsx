import AdminBookList from '@/components/AdminBookList';

export default async function AdminBooksPage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string | string[];
    view?: string | string[];
  }>;
}) {
  const { category, view } = await searchParams;
  const categoryCode =
    (Array.isArray(category) ? category[0] : category)?.trim() ?? '';

  const filter = !categoryCode && view === 'recent' ? view : undefined;
  return (
    <AdminBookList
      key={filter ?? categoryCode}
      categoryCode={categoryCode}
      view={filter}
    />
  );
}
