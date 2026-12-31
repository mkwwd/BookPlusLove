'use client';

import { useState } from 'react';

import PolicyArticles from '@/components/PrivacyPolicy';
import { CONSENT_VERSION, type Consent } from '@/lib/consent';

type Props = {
  initial?: Consent;
  byAdmin?: boolean;
  existing?: boolean;
  hasSensitiveInfo?: boolean;
  onContinue: (choice: Consent, clear: boolean) => void;
  pending?: boolean;
  error?: string;
};

const articleBox =
  'max-h-[min(40dvh,20rem)] overflow-y-auto rounded border border-amber-900/20 bg-white p-4 focus-visible:outline-2 focus-visible:outline-red-900 sm:p-5';

export default function ConsentStep({
  initial,
  byAdmin,
  existing,
  hasSensitiveInfo,
  onContinue,
  pending,
  error,
}: Props) {
  const [terms, setTerms] = useState(initial?.termsConsent ?? false);
  const [privacy, setPrivacy] = useState(initial?.privacyConsent ?? false);
  const [sensitive, setSensitive] = useState(
    initial?.sensitiveConsent ?? false,
  );
  const needsClear = existing && hasSensitiveInfo && !sensitive;
  const action = byAdmin
    ? '에 대한 회원 본인의 동의를 확인했습니다.'
    : '에 동의합니다.';
  return (
    <form
      data-admin-consent={byAdmin || undefined}
      className={`text-base leading-relaxed break-keep text-amber-950 ${byAdmin ? 'flex min-h-0 flex-col' : 'space-y-6'}`}
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        onContinue(
          {
            termsConsent: terms,
            privacyConsent: privacy,
            sensitiveConsent: sensitive,
            consentVersion: CONSENT_VERSION,
          },
          fields.has('clear'),
        );
      }}>
      <div
        className={
          byAdmin ? 'min-h-0 space-y-6 overflow-y-auto p-6 sm:p-8' : 'space-y-6'
        }>
        {existing ? (
          <header className="space-y-3">
            <h1 className="font-serif text-2xl">기존 회원님께 안내드립니다</h1>
            <p>
              도서관 이용약관과 개인정보 수집·이용 안내가 새로 마련되어 기존
              회원님께도 동의를 부탁드립니다.
            </p>
            <p>
              <strong className="text-red-900">
                다시 가입하실 필요는 없습니다.
              </strong>{' '}
              아래 필수 항목 두 가지에 동의하시면 기존 계정으로 계속 이용하실 수
              있습니다. 세례명과 소속 본당 정보 제공에 동의하지 않으셔도 도서를
              빌리실 수 있습니다.
            </p>
          </header>
        ) : (
          <h2 className="font-serif text-xl">
            1단계 · 약관 안내 및 개인정보 동의
          </h2>
        )}
        <section className="space-y-3 border-t border-amber-900/15 pt-5">
          <h3 className="font-semibold">책더하기사랑도서관 회원 이용약관</h3>
          <div
            role="region"
            aria-label="회원 이용약관 전문"
            tabIndex={0}
            className={articleBox}>
            <PolicyArticles document="membership" embedded />
          </div>
          <label className="flex cursor-pointer items-start gap-3 py-2 font-semibold text-red-900">
            <input
              className="mt-1 size-5 shrink-0 accent-red-900"
              name="terms"
              type="checkbox"
              required
              checked={terms}
              onChange={(e) => setTerms(e.target.checked)}
            />
            <span>[필수] 회원 이용약관{action}</span>
          </label>
        </section>
        <section className="space-y-3 border-t border-amber-900/15 pt-5">
          <h3 className="font-semibold">개인정보 수집·이용 및 처리방침</h3>
          <div
            role="region"
            aria-label="개인정보 처리방침 전문"
            tabIndex={0}
            className={articleBox}>
            <PolicyArticles embedded />
          </div>
          <p>
            회원 정보는 탈퇴 요청 또는 자격 상실 시까지 보유합니다. 필수 항목에
            동의하지 않으면 회원 서비스를 이용할 수 없습니다.
          </p>
          <label className="flex cursor-pointer items-start gap-3 py-2 font-semibold text-red-900">
            <input
              className="mt-1 size-5 shrink-0 accent-red-900"
              name="privacy"
              type="checkbox"
              required
              checked={privacy}
              onChange={(e) => setPrivacy(e.target.checked)}
            />
            <span>[필수] 개인정보 수집·이용{action}</span>
          </label>
        </section>
        <section className="space-y-3 border-t border-amber-900/15 pt-5">
          <h3 className="font-semibold">세례명 및 소속 본당 정보 수집·이용</h3>
          <div
            role="region"
            aria-label="민감정보 수집·이용 안내"
            tabIndex={0}
            className={articleBox}>
            <PolicyArticles document="sensitive" embedded />
          </div>
          <label className="flex cursor-pointer items-start gap-3 py-2 font-semibold">
            <input
              className="mt-1 size-5 shrink-0 accent-red-900"
              type="checkbox"
              checked={sensitive}
              onChange={(e) => setSensitive(e.target.checked)}
            />
            <span>[선택] 세례명 및 소속 본당(민감정보) 수집·이용{action}</span>
          </label>
          {needsClear && (
            <label className="bg-petal-200 flex cursor-pointer items-start gap-3 rounded p-4 text-red-900">
              <input
                type="checkbox"
                className="mt-1 size-5 shrink-0 accent-red-900"
                name="clear"
                required
              />
              <span>
                선택 동의 없이 계속하려면 기존 세례명과 본당을 삭제해야 합니다.
                두 정보의 삭제를 확인합니다.
              </span>
            </label>
          )}
          {!existing && hasSensitiveInfo && !sensitive && (
            <p className="text-red-900">
              다음 단계로 넘어가면 입력한 세례명과 본당이 비워집니다.
            </p>
          )}
        </section>
      </div>
      <div
        className={
          byAdmin
            ? 'shrink-0 space-y-3 border-t border-amber-900/20 bg-white px-6 py-4 sm:px-8'
            : 'space-y-6 border-t border-amber-900/20 pt-5'
        }>
        <label className="flex cursor-pointer items-center gap-3">
          <input
            className="size-6 shrink-0 accent-red-900"
            type="checkbox"
            checked={terms && privacy && sensitive}
            onChange={(e) => {
              const all = e.target.checked;
              setTerms(all);
              setPrivacy(all);
              setSensitive(all);
            }}
          />
          <span>
            <strong className="block text-lg">
              {byAdmin ? '회원의 모든 동의 확인' : '모두 동의하기'}
            </strong>
            <span className="text-sm text-amber-900">
              선택 항목인 세례명 및 소속 본당 정보 수집·이용도 포함합니다.
            </span>
          </span>
        </label>
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded bg-red-900 px-3 py-3 text-lg font-medium text-white hover:bg-red-800 disabled:opacity-50">
          {pending
            ? '저장 중...'
            : existing
              ? '동의하고 계속하기'
              : '다음 · 회원정보 입력'}
        </button>
      </div>
    </form>
  );
}
