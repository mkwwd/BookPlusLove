import CatalogResults, { type SearchParams } from '../CatalogResults';

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return <CatalogResults raw={await searchParams} browse />;
}
