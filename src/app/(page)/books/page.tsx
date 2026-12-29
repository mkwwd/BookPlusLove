import CatalogResults, { type SearchParams } from './CatalogResults';

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return <CatalogResults raw={await searchParams} />;
}
