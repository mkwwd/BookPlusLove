import { ListSkeleton } from '@/components/LoadingSkeleton';

export default function Loading() {
  return (
    <div className="page-bg min-h-screen">
      <div className="mx-auto max-w-screen-2xl px-4 py-8 sm:px-8 lg:px-12">
        <div className="mb-8 h-10 w-48 rounded bg-amber-950/10 motion-safe:animate-pulse" />
        <ListSkeleton />
      </div>
    </div>
  );
}
