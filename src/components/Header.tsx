import { headers } from 'next/headers';

import HeaderBar from '@/components/HeaderBar';
import HeaderBrand from '@/components/HeaderBrand';
import HeaderTopBar from '@/components/HeaderTopBar';

export default async function Header() {
  const navigation = (await headers()).get('x-library-navigation');
  const isAdmin = navigation === 'admin';

  return (
    <HeaderBar>
      <div className="mx-auto max-w-screen-2xl px-4 sm:px-8 lg:px-12">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 sm:gap-x-6">
          <HeaderBrand />
          <HeaderTopBar
            isLoggedIn={isAdmin || navigation === 'member'}
            isAdmin={isAdmin}
          />
        </div>
      </div>
    </HeaderBar>
  );
}
