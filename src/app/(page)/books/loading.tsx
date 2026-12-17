import { SearchSkeleton } from '@/components/LoadingSkeleton';

export default function LoadingBooks() {
  return (
    <div className="page-bg min-h-screen">
      <div className="mx-auto max-w-screen-2xl px-4 py-8 sm:px-8 lg:px-12">
        <div className="mb-6 h-9 w-40 rounded bg-amber-950/10" />
        <div className="mb-8 h-16 max-w-lg rounded-full bg-amber-950/5" />
        <SearchSkeleton />
      </div>
    </div>
  );
}
