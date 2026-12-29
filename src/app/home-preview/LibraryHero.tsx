import { getImageProps } from 'next/image';

import HeroSectionContent from '@/components/HeroSectionContent';

import styles from './preview.module.css';

function HeroBackground() {
  const common = {
    alt: '',
    fill: true,
    sizes: '100vw',
    loading: 'eager' as const,
  };
  const { props: mobile } = getImageProps({
    ...common,
    src: '/image/book6.png',
  });
  const { props: desktop } = getImageProps({
    ...common,
    src: '/image/book5.png',
  });
  return (
    <picture className="fixed inset-0 -z-10 bg-stone-800">
      <source
        media="(min-width: 48rem)"
        sizes={desktop.sizes}
        srcSet={desktop.srcSet}
      />
      <img
        {...mobile}
        alt=""
        fetchPriority="high"
        className="object-cover object-center"
      />
    </picture>
  );
}

export default function LibraryHero() {
  return (
    <div className={styles.hero}>
      <HeroBackground />
      <section className="flex min-h-[560px] items-center justify-center">
        <HeroSectionContent
          firstPart="깊이 있는 독서 "
          secondPart="믿음의 시작이 되는 공간"
          subText="◈ 찾고 싶은 도서를 빠르게 검색해보세요 ◈"
          placeholder="책 제목이나 저자를 입력해주세요"
        />
      </section>
    </div>
  );
}
