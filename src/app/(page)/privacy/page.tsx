import PolicyArticles from '@/components/PrivacyPolicy';

export default function PrivacyPage() {
  return (
    <main className="page-bg min-h-screen">
      <article className="mx-auto max-w-3xl space-y-8 px-5 py-10 text-base leading-relaxed break-keep text-amber-950 sm:py-14">
        <header className="border-b border-amber-900/20 pb-6">
          <p className="text-red-900">책더하기사랑도서관 · 검토용 초안</p>
          <h1 className="mt-2 font-serif text-3xl">개인정보 처리방침</h1>
        </header>
        <PolicyArticles />
        <a
          className="block text-red-900 underline underline-offset-4"
          href="https://www.kccei.com/fro_end/html/main/policy.php">
          교육원 개인정보 처리방침
        </a>
      </article>
    </main>
  );
}
