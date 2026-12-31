'use client';

import { useState } from 'react';

import { useMutation } from '@tanstack/react-query';

import EmailFields from '@/components/EmailFields';
import ParishSearchModal, {
  SelectedParish,
} from '@/components/ParishSearchModal';
import {
  BIRTH_MONTHS,
  BIRTH_YEARS,
  formatBirthdate,
  getDaysInMonth,
  parseBirthdate,
} from '@/lib/birthdate';
import { isSyntheticEmail } from '@/lib/email';
import { formatPhoneNumber } from '@/lib/validation';

export interface Member {
  id: number;
  userId: string;
  name: string;
  email: string;
  phone: string;
  birthdate: string | null;
  address: string | null;
  baptismalName: string | null;
  parishName: string | null;
  joinedAt: string;
  role: string;
}

export default function MemberProfileForm({
  member,
  onClose,
  onChanged,
}: {
  member: Member;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState(member.name);
  const [phone, setPhone] = useState(member.phone);

  const initialEmail = isSyntheticEmail(member.email) ? '' : member.email;
  const [emailId, setEmailId] = useState(initialEmail.split('@')[0] ?? '');
  const [emailDomain, setEmailDomain] = useState(
    initialEmail.split('@')[1] ?? '',
  );

  const parsedBirth = parseBirthdate(member.birthdate);
  const [birthYear, setBirthYear] = useState(parsedBirth.year);
  const [birthMonth, setBirthMonth] = useState(parsedBirth.month);
  const [birthDay, setBirthDay] = useState(parsedBirth.day);
  const daysInSelectedMonth = getDaysInMonth(birthYear, birthMonth);

  const [baptismalName, setBaptismalName] = useState(
    member.baptismalName ?? '',
  );
  const [address, setAddress] = useState(member.address ?? '');
  const [parish, setParish] = useState<SelectedParish | null>(null);
  const [isParishModalOpen, setIsParishModalOpen] = useState(false);

  const {
    mutate: save,
    isPending: isSaving,
    error: saveError,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/members/${member.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email:
            emailId.trim() && emailDomain.trim()
              ? `${emailId.trim()}@${emailDomain.trim()}`
              : '',
          birthdate: formatBirthdate(birthYear, birthMonth, birthDay),
          baptismalName: baptismalName.trim(),
          address: address.trim(),
          ...(parish ? { parishId: parish.id } : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '저장에 실패했습니다.');
    },
    onSuccess: () => {
      onChanged();
      onClose();
    },
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-sm text-amber-800">아이디</p>
          <p className="text-base text-amber-950">{member.userId}</p>
        </div>
        <div>
          <p className="mb-1.5 text-sm text-amber-800">가입일</p>
          <p className="text-base text-amber-950">
            {member.joinedAt.slice(0, 10)}
          </p>
        </div>

        <div>
          <label className="mb-1.5 block text-sm text-amber-800">이름</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-sm text-amber-800">
            전화번호
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(formatPhoneNumber(e.target.value))}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-sm text-amber-800">
            이메일 (선택)
          </label>
          <EmailFields
            autoComplete="off"
            emailId={emailId}
            emailDomain={emailDomain}
            onEmailIdChange={setEmailId}
            onEmailDomainChange={setEmailDomain}
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-sm text-amber-800">
            생년월일 (선택)
          </label>
          <div className="flex gap-2">
            <select
              value={birthYear}
              onChange={(e) => {
                setBirthYear(e.target.value);
                if (
                  Number(birthDay) > getDaysInMonth(e.target.value, birthMonth)
                ) {
                  setBirthDay('');
                }
              }}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-2 py-2 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
              <option value="">년</option>
              {BIRTH_YEARS.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
            <select
              value={birthMonth}
              onChange={(e) => {
                setBirthMonth(e.target.value);
                if (
                  Number(birthDay) > getDaysInMonth(birthYear, e.target.value)
                ) {
                  setBirthDay('');
                }
              }}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-2 py-2 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
              <option value="">월</option>
              {BIRTH_MONTHS.map((month) => (
                <option key={month} value={month}>
                  {month}
                </option>
              ))}
            </select>
            <select
              value={birthDay}
              onChange={(e) => setBirthDay(e.target.value)}
              className="w-full rounded border border-amber-900/20 bg-white/50 px-2 py-2 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none">
              <option value="">일</option>
              {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map(
                (day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ),
              )}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-sm text-amber-800">세례명</label>
          <input
            type="text"
            value={baptismalName}
            onChange={(e) => setBaptismalName(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-sm text-amber-800">본당</label>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={parish?.name ?? member.parishName ?? ''}
              placeholder="변경하려면 검색"
              className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2 text-base placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setIsParishModalOpen(true)}
              className="hover:bg-petal-50 shrink-0 rounded border border-amber-900/20 bg-white/50 px-3 py-2 text-sm text-amber-950">
              검색
            </button>
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1.5 block text-sm text-amber-800">주소</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2 text-base focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
          />
        </div>
      </div>

      {saveError && <p className="text-sm text-red-600">{saveError.message}</p>}
      <button
        type="button"
        disabled={isSaving}
        onClick={() => save()}
        className="block w-full rounded bg-red-900 px-5 py-2.5 text-base font-medium text-white transition hover:bg-red-800 disabled:opacity-50 sm:w-auto">
        {isSaving ? '저장 중...' : '정보 저장'}
      </button>

      {isParishModalOpen && (
        <ParishSearchModal
          onClose={() => setIsParishModalOpen(false)}
          onSelect={(selected) => {
            setParish(selected);
            setIsParishModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
