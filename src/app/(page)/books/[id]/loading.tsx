export default function LoadingBook() {
  return (
    <div className="page-bg min-h-screen" role="status">
      <span className="sr-only">도서 정보를 불러오는 중입니다.</span>
      <div
        aria-hidden="true"
        className="mx-auto max-w-screen-2xl px-4 py-8 motion-safe:animate-pulse sm:px-8 lg:px-12">
        <div className="mb-6 h-6 w-32 rounded bg-amber-950/10" />
        <div className="flex flex-wrap gap-8 rounded-lg border border-amber-900/10 bg-white/70 p-8">
          <div className="mx-auto aspect-[5/6] w-40 rounded bg-amber-950/10" />
          <div className="min-w-48 flex-1 space-y-6">
            <div className="h-10 w-3/4 rounded bg-amber-950/10" />
            <div className="h-6 w-1/2 rounded bg-amber-950/5" />
          </div>
          <div className="h-24 w-full rounded bg-amber-950/5" />
        </div>
      </div>
    </div>
  );
}
