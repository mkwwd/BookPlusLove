export function SearchSkeleton() {
  return (
    <div
      role="status"
      className="divide-y divide-amber-900/10 rounded-lg border border-amber-900/10 bg-white/70 motion-safe:animate-pulse">
      <span className="sr-only">검색 결과를 불러오는 중입니다.</span>
      {[0, 1, 2].map((i) => (
        <div
          aria-hidden="true"
          key={i}
          className="flex flex-col gap-6 p-6 sm:flex-row sm:gap-8 sm:p-8">
          <div className="mx-auto aspect-[5/6] w-24 shrink-0 rounded bg-amber-950/10" />
          <div className="flex-1">
            <div className="h-8 w-2/3 rounded bg-amber-950/10" />
            <div className="mt-4 h-5 w-1/2 rounded bg-amber-950/5" />
            <div className="mt-8 h-20 rounded bg-amber-950/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div role="status" className="space-y-6 py-4 motion-safe:animate-pulse">
      <span className="sr-only">목록을 불러오는 중입니다.</span>
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex gap-6 border-b border-amber-900/10 pb-5">
          <div className="h-5 w-1/6 rounded bg-amber-950/10" />
          <div className="h-5 w-1/2 rounded bg-amber-950/5" />
          <div className="ml-auto h-5 w-1/6 rounded bg-amber-950/10" />
        </div>
      ))}
    </div>
  );
}
