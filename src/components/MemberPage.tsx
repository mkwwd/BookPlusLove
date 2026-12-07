'use client';

import { useState } from 'react';

import { useMutation } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  Heart,
  Pencil,
  Undo2,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';

import { setFavorite } from '@/components/FavoriteBookButton';
import MemberBookshelf from '@/components/MemberBookshelf';
import MemberEmailForm from '@/components/MemberEmailForm';
import MemberPasswordForm from '@/components/MemberPasswordForm';
import {
  loanDay,
  loanStatus,
  type MemberBook,
  type MemberDonation,
  type MemberLoan,
  type MemberProfile,
  type ParishOption,
  type ReturnedBook,
} from '@/lib/mypage';
import { formatPhoneNumber } from '@/lib/validation';

const tabs = [
  ['active', '대출 중'],
  ['history', '반납 내역'],
  ['favorites', '관심 도서'],
  ['donations', '기증 도서'],
  ['profile', '내 정보'],
] as const;

type Tab = (typeof tabs)[number][0];
const action =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded border border-amber-900/25 bg-white px-3 text-sm font-medium text-amber-950 hover:bg-amber-50 disabled:opacity-60';
const field =
  'min-h-11 w-full rounded border border-amber-900/25 bg-white px-3 py-2 text-base text-amber-950';
const rowsClass =
  'divide-y divide-amber-900/10 border-y border-amber-900/15 bg-white/65';

function SectionMessage({ children }: { children: string }) {
  return (
    <p className="border-y border-amber-900/15 py-8 text-center text-amber-800">
      {children}
    </p>
  );
}

function ActiveLoans({
  loans,
  today,
}: {
  loans: MemberLoan[] | null;
  today: string;
}) {
  return (
    <section aria-labelledby="member-loans-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="member-loans-heading"
          className="font-serif text-2xl text-amber-950">
          대출 중인 도서
        </h2>
        {!!loans?.length && (
          <span className="flex items-center gap-1.5 text-sm text-amber-800">
            <CalendarDays className="size-4" aria-hidden="true" /> 반납 예정일
          </span>
        )}
      </div>
      {!loans ? (
        <SectionMessage>대출 내역을 불러오지 못했어요.</SectionMessage>
      ) : !loans.length ? (
        <SectionMessage>대출 중인 도서가 없어요.</SectionMessage>
      ) : (
        <ul className={rowsClass}>
          {loans.map((loan) => {
            const status = loanStatus(loan.dueAt, today);
            const attention = status !== '대출 중';
            const title = loan.book?.title ?? '도서 정보 없음';
            return (
              <li
                key={loan.id}
                className="flex items-center justify-between gap-3 px-3 py-3 sm:px-4 sm:py-4">
                <div className="min-w-0">
                  {loan.book ? (
                    <Link
                      href={`/books/${loan.book.id}?from=mypage`}
                      className="font-semibold wrap-anywhere break-keep text-amber-950 hover:underline">
                      {title}
                    </Link>
                  ) : (
                    <p className="font-semibold text-amber-950">{title}</p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-x-2 text-sm text-amber-800">
                    {loan.book?.author && (
                      <span className="wrap-anywhere">{loan.book.author}</span>
                    )}
                    {loan.regNo && (
                      <span className="wrap-anywhere tabular-nums">
                        {loan.regNo}
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid shrink-0 justify-items-end gap-1">
                  <span
                    className={`text-sm font-semibold tabular-nums ${attention ? 'text-red-900' : 'text-amber-950'}`}>
                    {loanDay(loan.dueAt ?? '') || '미정'}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs ${attention ? 'bg-red-50 text-red-900' : 'bg-stone-100 text-amber-950'}`}>
                    {status}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function FavoriteBooks({ books }: { books: MemberBook[] | null }) {
  const [items, setItems] = useState(books ?? []);
  const [removed, setRemoved] = useState<MemberBook | null>(null);
  const [status, setStatus] = useState('');
  const { mutate, isPending, error } = useMutation({
    mutationFn: ({ book, saved }: { book: MemberBook; saved: boolean }) =>
      setFavorite(book.id, saved),
    onSuccess: (_, { book, saved }) => {
      setItems((previous) =>
        saved
          ? [book, ...previous]
          : previous.filter((item) => item.id !== book.id),
      );
      setRemoved(saved ? null : book);
      setStatus(saved ? '관심 도서에 다시 넣었어요.' : '관심 도서에서 뺐어요.');
    },
  });

  return (
    <section aria-labelledby="member-favorites-heading">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          id="member-favorites-heading"
          className="font-serif text-2xl text-amber-950">
          관심 도서
        </h2>
        {!!items.length && (
          <span className="text-sm text-amber-800">
            {items.length.toLocaleString('ko-KR')}권
          </span>
        )}
      </div>
      {!books ? (
        <SectionMessage>관심 도서를 불러오지 못했어요.</SectionMessage>
      ) : !items.length ? (
        <SectionMessage>관심 도서가 없어요.</SectionMessage>
      ) : (
        <ul className={rowsClass}>
          {items.map((book) => (
            <li
              key={book.id}
              className="flex items-center justify-between gap-3 px-3 py-2 sm:px-4">
              <div className="min-w-0">
                <Link
                  href={`/books/${book.id}?from=mypage-favorites`}
                  className="font-semibold wrap-anywhere break-keep text-amber-950 hover:underline">
                  {book.title}
                </Link>
                {book.author && (
                  <p className="mt-1 text-sm wrap-anywhere text-amber-800">
                    {book.author}
                  </p>
                )}
              </div>
              <button
                type="button"
                title="관심 도서에서 빼기"
                aria-label={`${book.title}, 관심 도서에서 빼기`}
                disabled={isPending}
                onClick={() => mutate({ book, saved: false })}
                className="grid size-11 shrink-0 place-items-center rounded text-red-900 hover:bg-red-50 disabled:opacity-60">
                <Heart aria-hidden="true" className="size-5 fill-current" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {status && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-amber-900">
          <p role="status">{status}</p>
          {removed && (
            <button
              type="button"
              className={action}
              disabled={isPending}
              onClick={() => mutate({ book: removed, saved: true })}>
              <Undo2 aria-hidden="true" className="size-4" /> 되돌리기
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-900">
          {error.message}
        </p>
      )}
    </section>
  );
}

function Profile({
  initial,
  parishes,
}: {
  initial: MemberProfile;
  parishes: ParishOption[] | null;
}) {
  const [profile, setProfile] = useState(initial);
  const [phone, setPhone] = useState(initial.phone);
  const [parishId, setParishId] = useState(initial.parishId);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const { mutate, reset, isPending, error } = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/mypage/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, parishId }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(body?.error ?? '회원 정보를 저장하지 못했습니다.');
      return body as Pick<MemberProfile, 'phone' | 'parishId'>;
    },
    onSuccess: (updated) => {
      setProfile((previous) => ({ ...previous, ...updated }));
      setEditing(false);
      setSaved(true);
    },
  });
  const parishName = parishes?.find(
    (parish) => parish.id === profile.parishId,
  )?.name;
  const rows = [
    ['이름', profile.name],
    ['아이디', profile.userId],
    ['이메일', profile.email ?? '미등록'],
    ...(!editing
      ? [
          ['연락처', profile.phone || '미등록'],
          [
            '본당',
            parishName ??
              (profile.parishId === null ? '미등록' : '확인할 수 없음'),
          ],
        ]
      : []),
  ];

  return (
    <section aria-labelledby="member-profile-heading">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          id="member-profile-heading"
          className="font-serif text-2xl text-amber-950">
          회원 정보
        </h2>
        {!editing && parishes && (
          <button
            type="button"
            className={action}
            onClick={() => {
              reset();
              setSaved(false);
              setPhone(profile.phone);
              setParishId(profile.parishId);
              setEditing(true);
            }}>
            <Pencil aria-hidden="true" className="size-4" /> 수정
          </button>
        )}
      </div>
      <dl className={rowsClass}>
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 px-3 py-2.5 sm:px-4">
            <dt className="text-sm text-amber-800">{label}</dt>
            <dd className="wrap-anywhere text-amber-950">
              {label === '이메일' ? (
                <MemberEmailForm
                  email={profile.email}
                  onChanged={(email) =>
                    setProfile((previous) => ({ ...previous, email }))
                  }
                />
              ) : (
                value
              )}
            </dd>
          </div>
        ))}
      </dl>
      {editing && parishes && (
        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!isPending) mutate();
          }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm text-amber-950">
              연락처
              <input
                type="tel"
                autoComplete="tel"
                required
                className={field}
                value={phone}
                onChange={(event) =>
                  setPhone(formatPhoneNumber(event.target.value))
                }
              />
            </label>
            <label className="grid gap-1.5 text-sm text-amber-950">
              본당
              <select
                className={field}
                value={parishId ?? ''}
                onChange={(event) =>
                  setParishId(
                    event.target.value === ''
                      ? null
                      : Number(event.target.value),
                  )
                }>
                <option value="">선택 안 함</option>
                {parishes.map((parish) => (
                  <option key={parish.id} value={parish.id}>
                    {parish.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-900">
              {error.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={action}
              disabled={isPending}
              onClick={() => setEditing(false)}>
              취소
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-11 items-center gap-2 rounded bg-red-900 px-4 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60">
              <Check aria-hidden="true" className="size-4" />{' '}
              {isPending ? '저장 중' : '저장'}
            </button>
          </div>
        </form>
      )}
      {!parishes && (
        <p className="mt-3 text-sm text-amber-800">
          본당 목록을 불러오지 못했어요.
        </p>
      )}
      {saved && (
        <p role="status" className="mt-3 text-sm text-emerald-800">
          회원 정보를 수정했어요.
        </p>
      )}
    </section>
  );
}

function Donations({ donations }: { donations: MemberDonation[] | null }) {
  return (
    <section aria-labelledby="member-donations-heading">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          id="member-donations-heading"
          className="font-serif text-2xl text-amber-950">
          기증한 도서
        </h2>
        {!!donations?.length && (
          <span className="text-sm text-amber-800">
            {donations.length.toLocaleString('ko-KR')}권
          </span>
        )}
      </div>
      {!donations ? (
        <SectionMessage>기증 도서를 불러오지 못했어요.</SectionMessage>
      ) : !donations.length ? (
        <SectionMessage>계정에 연결된 기증 도서가 없어요.</SectionMessage>
      ) : (
        <ul className={rowsClass}>
          {donations.map(({ copyId, regNo, book }) => (
            <li
              key={copyId}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-3 sm:px-4">
              <div className="min-w-0 flex-1 basis-32">
                {book ? (
                  <Link
                    href={`/books/${book.id}?from=mypage-donations`}
                    className="font-semibold wrap-anywhere break-keep text-amber-950 hover:underline">
                    {book.title}
                  </Link>
                ) : (
                  <p className="font-semibold text-amber-950">도서 정보 없음</p>
                )}
                {book?.author && (
                  <p className="mt-1 text-sm wrap-anywhere text-amber-800">
                    {book.author}
                  </p>
                )}
              </div>
              <span className="text-sm text-amber-800 tabular-nums">
                <span className="sr-only">등록번호 </span>
                {regNo}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function MemberPage({
  profile,
  active,
  history,
  favorites,
  donations,
  parishes,
  today,
  initialTab,
}: {
  profile: MemberProfile;
  active: MemberLoan[] | null;
  history: ReturnedBook[] | null;
  favorites: MemberBook[] | null;
  donations: MemberDonation[] | null;
  parishes: ParishOption[] | null;
  today: string;
  initialTab: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  return (
    <main className="page-bg flex-1">
      <div className="mx-auto max-w-5xl px-4 pt-8 pb-14 sm:px-8 sm:pt-10">
        <h1 className="font-serif text-3xl text-amber-950 sm:text-4xl">
          마이페이지
        </h1>
        <p className="mt-2 flex items-center gap-2 text-amber-800">
          <UserRound aria-hidden="true" className="size-4 shrink-0" />
          <span className="wrap-anywhere">{profile.name} 님</span>
        </p>
        <div
          role="group"
          aria-label="마이페이지 보기"
          className="mt-6 grid grid-cols-5 border-b border-amber-900/15 sm:flex sm:gap-3">
          {tabs.map(([value, title]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              aria-controls={`member-panel-${value}`}
              onClick={() => setTab(value)}
              className="flex min-h-12 min-w-0 flex-wrap items-center justify-center gap-x-1 border-b-2 border-transparent px-0.5 py-1 text-center text-xs break-keep text-amber-800 hover:bg-amber-50 aria-pressed:border-red-900 aria-pressed:font-semibold aria-pressed:text-red-900 sm:px-3 sm:text-base">
              <span>{title}</span>
              {value === 'active' && !!active?.length && (
                <span className="rounded-full bg-red-50 px-1 text-xs text-red-900 sm:px-1.5">
                  {active.length}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="pt-6">
          <div id="member-panel-active" hidden={tab !== 'active'}>
            <ActiveLoans loans={active} today={today} />
          </div>
          <div id="member-panel-history" hidden={tab !== 'history'}>
            {history ? (
              <MemberBookshelf history={history} />
            ) : (
              <SectionMessage>반납 내역을 불러오지 못했어요.</SectionMessage>
            )}
          </div>
          <div id="member-panel-favorites" hidden={tab !== 'favorites'}>
            <FavoriteBooks books={favorites} />
          </div>
          <div id="member-panel-donations" hidden={tab !== 'donations'}>
            <Donations donations={donations} />
          </div>
          <div id="member-panel-profile" hidden={tab !== 'profile'}>
            <Profile initial={profile} parishes={parishes} />
            <MemberPasswordForm />
          </div>
        </div>
      </div>
    </main>
  );
}
