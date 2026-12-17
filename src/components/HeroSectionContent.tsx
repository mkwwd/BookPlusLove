import { Search } from 'lucide-react';
import Form from 'next/form';

export default function HeroSectionContent({
  firstPart,
  secondPart,
  subText,
  placeholder,
}: {
  firstPart: string;
  secondPart: string;
  subText: string;
  placeholder: string;
}) {
  return (
    <div className="relative mx-auto max-w-5xl px-4 pt-50 pb-16 text-center">
      <p className="mb-5 font-serif text-2xl text-white [filter:drop-shadow(0_0_14px_rgba(253,230,138,0.9))_drop-shadow(0_2px_8px_rgba(0,0,0,0.6))] sm:text-6xl">
        <span className="inline-block motion-safe:animate-[hero-enter_300ms_ease-out]">
          <span className="mb-3 inline-block">{firstPart}</span>
          <br></br>
          <span className="inline-block">{secondPart}</span>
        </span>
      </p>

      <div>
        <p className="mb-5 text-base text-amber-50 [filter:drop-shadow(0_0_10px_rgba(253,230,138,0.85))_drop-shadow(0_1px_6px_rgba(0,0,0,0.6))] sm:text-[26px]">
          {subText}
        </p>

        <Form action="/books" className="relative mx-auto max-w-lg">
          <Search className="absolute top-1/2 left-5 h-5 w-5 -translate-y-1/2 text-amber-900/50" />
          <input
            type="text"
            name="q"
            placeholder={placeholder}
            className="w-full rounded-full bg-white/95 py-4 pr-5 pl-12 text-lg text-amber-950 shadow-lg placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none lg:text-2xl"
          />
        </Form>
      </div>
    </div>
  );
}
