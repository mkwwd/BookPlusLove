'use client';

import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownWideNarrow,
  Church,
  Eye,
  EyeOff,
  Search,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';

import BorrowerDialog from '@/components/BorrowerDialog';
import MemberProfileForm, { type Member } from '@/components/MemberProfileForm';
import MemberRegisterForm from '@/components/MemberRegisterForm';
import Modal from '@/components/Modal';
import { isSyntheticEmail } from '@/lib/email';
import { generateRandomPassword, isValidPassword } from '@/lib/validation';

const ROLE_STYLE: Record<string, string> = {
  ADMIN: 'bg-red-100 text-red-800',
  USER: 'bg-slate-200 text-slate-800',
};

const ROLE_LABEL: Record<string, string> = {
  ADMIN: '관리자',
  USER: '일반회원',
};

// 회원이 기억하기 쉬운 초기화 비밀번호. 8자 이상 + 특수문자 포함
// 정책은 그대로 지키면서, 관리자가 전화로 불러주기 쉬운 값으로 정했다.
const DEFAULT_RESET_PASSWORD = '@0000000';

const MAX_ADMIN_COUNT = 5;

function displayEmail(email: string): string {
  return isSyntheticEmail(email) ? '-' : email;
}

function MemberDetailModal({
  member,
  adminCount,
  onClose,
  onChanged,
}: {
  member: Member;
  adminCount: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [role, setRole] = useState(member.role);

  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const {
    mutate: changeRole,
    isPending: isChangingRole,
    error: roleChangeError,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/members/${member.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '권한 변경에 실패했습니다.');
    },
    onSuccess: () => {
      onChanged();
      onClose();
    },
  });

  const {
    mutate: removeMember,
    isPending: isDeleting,
    error: deleteError,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/members/${member.id}`, {
        method: 'DELETE',
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '삭제에 실패했습니다.');
    },
    onSuccess: () => {
      onChanged();
      onClose();
    },
  });

  const {
    mutate: resetPassword,
    isPending: isResettingPassword,
    isSuccess: isPasswordResetDone,
    error: passwordResetError,
  } = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/admin/members/${member.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword }),
      });
      const body = await res.json();
      if (!res.ok)
        throw new Error(body.error ?? '비밀번호 변경에 실패했습니다.');
    },
  });

  const handleChangeRole = () => {
    if (
      window.confirm(
        `${member.name}님의 권한을 ${ROLE_LABEL[role]}(으)로 변경할까요?`,
      )
    ) {
      changeRole();
    }
  };

  const handleResetPassword = () => {
    if (!isValidPassword(newPassword)) return;
    if (
      window.confirm(
        `${member.name}님의 비밀번호를 초기화할까요? 새 비밀번호를 회원에게 직접 전달해주셔야 해요.`,
      )
    ) {
      resetPassword();
    }
  };

  const handleDelete = () => {
    if (
      window.confirm(
        `${member.name}님을 정말 탈퇴(삭제)시키겠습니까? 이 작업은 되돌릴 수 없습니다.`,
      )
    ) {
      removeMember();
    }
  };

  return (
    <div className="space-y-4">
      <MemberProfileForm
        member={member}
        onClose={onClose}
        onChanged={onChanged}
      />

      <div className="border-t border-amber-900/10 pt-4">
        <label className="mb-1.5 block text-base font-medium text-amber-950">
          권한
        </label>
        {member.role !== 'ADMIN' && adminCount >= MAX_ADMIN_COUNT && (
          <p className="mb-1.5 text-sm text-amber-800">
            관리자가 이미 {MAX_ADMIN_COUNT}명이라 더 지정할 수 없어요.
          </p>
        )}
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2.5 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/30 focus:outline-none sm:w-auto">
          <option value="USER">일반회원</option>
          <option
            value="ADMIN"
            disabled={member.role !== 'ADMIN' && adminCount >= MAX_ADMIN_COUNT}>
            관리자
          </option>
        </select>

        {roleChangeError && (
          <p className="mt-2 text-sm text-red-600">{roleChangeError.message}</p>
        )}

        <button
          type="button"
          disabled={role === member.role || isChangingRole}
          onClick={handleChangeRole}
          className="mt-3 block w-full rounded bg-red-900 px-5 py-2.5 text-base font-medium text-white transition hover:bg-red-800 disabled:opacity-50 sm:w-auto">
          {isChangingRole ? '변경 중...' : '권한 변경'}
        </button>
      </div>

      <div className="border-t border-amber-900/10 pt-4">
        <label className="mb-1.5 block text-base font-medium text-amber-950">
          비밀번호 초기화
        </label>
        <div className="flex gap-2">
          <div className="relative w-full">
            <input
              type={showNewPassword ? 'text' : 'password'}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="8자 이상, 특수문자 포함"
              className="w-full rounded border border-amber-900/20 bg-white/50 px-3 py-2.5 text-base placeholder:text-amber-900/40 focus:ring-2 focus:ring-amber-900/30 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowNewPassword(!showNewPassword)}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-amber-950 hover:text-red-800">
              {showNewPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setNewPassword(DEFAULT_RESET_PASSWORD)}
            className="hover:bg-petal-50 shrink-0 rounded border border-amber-900/20 bg-white/50 px-3 py-2.5 text-sm text-amber-950">
            초기값
          </button>
          <button
            type="button"
            onClick={() => setNewPassword(generateRandomPassword())}
            className="hover:bg-petal-50 shrink-0 rounded border border-amber-900/20 bg-white/50 px-3 py-2.5 text-sm text-amber-950">
            무작위 생성
          </button>
        </div>

        {newPassword && !isValidPassword(newPassword) && (
          <p className="mt-2 text-sm text-red-600">
            8자 이상, 특수문자를 포함해야 합니다.
          </p>
        )}
        {passwordResetError && (
          <p className="mt-2 text-sm text-red-600">
            {passwordResetError.message}
          </p>
        )}
        {isPasswordResetDone && (
          <p className="mt-2 text-sm text-amber-950">
            비밀번호가 변경됐어요. 회원에게 직접 전달해주세요.
          </p>
        )}

        <button
          type="button"
          disabled={!isValidPassword(newPassword) || isResettingPassword}
          onClick={handleResetPassword}
          className="mt-3 block w-full rounded bg-red-900 px-5 py-2.5 text-base font-medium text-white transition hover:bg-red-800 disabled:opacity-50 sm:w-auto">
          {isResettingPassword ? '변경 중...' : '비밀번호 변경'}
        </button>
      </div>

      <div className="border-t border-amber-900/10 pt-4">
        {deleteError && (
          <p className="mb-2 text-sm text-red-600">{deleteError.message}</p>
        )}
        <button
          type="button"
          disabled={isDeleting}
          onClick={handleDelete}
          className="w-full rounded border border-red-800 px-5 py-2.5 text-base font-medium text-red-800 transition hover:bg-red-50 disabled:opacity-50 sm:w-auto">
          {isDeleting ? '탈퇴 처리 중...' : '회원 탈퇴(삭제)'}
        </button>
      </div>
    </div>
  );
}

function MembersTable({
  members,
  isLoading,
  emptyText,
  onSelect,
}: {
  members: Member[];
  isLoading: boolean;
  emptyText: string;
  onSelect: (member: Member) => void;
}) {
  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-amber-900/20 bg-white/40 shadow-sm backdrop-blur-sm">
        <table className="w-full min-w-max text-left text-base whitespace-nowrap">
          <thead className="border-b border-amber-900/20 text-amber-800">
            <tr>
              <th className="px-5 py-3 font-medium">아이디</th>
              <th className="px-5 py-3 font-medium">이름</th>
              <th className="px-5 py-3 font-medium">이메일</th>
              <th className="px-5 py-3 font-medium">가입일</th>
              <th className="px-5 py-3 font-medium">권한</th>
              <th className="px-5 py-3 font-medium">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-amber-900/10">
            {isLoading ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-5 py-8 text-center text-amber-900/50">
                  불러오는 중...
                </td>
              </tr>
            ) : members.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-5 py-8 text-center text-amber-900/50">
                  {emptyText}
                </td>
              </tr>
            ) : (
              members.map((member) => (
                <tr key={member.id}>
                  <td className="px-5 py-3 text-amber-950">{member.userId}</td>
                  <td className="px-5 py-3 text-amber-950">{member.name}</td>
                  <td className="px-5 py-3 text-amber-800">
                    {displayEmail(member.email)}
                  </td>
                  <td className="px-5 py-3 text-amber-800">
                    {member.joinedAt.slice(0, 10)}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`rounded px-2 py-1 text-sm font-medium ${ROLE_STYLE[member.role]}`}>
                      {member.role}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <button
                      type="button"
                      onClick={() => onSelect(member)}
                      className="text-sm text-amber-800 hover:text-amber-950 hover:underline">
                      상세보기
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AdminMembersPage() {
  const queryClient = useQueryClient();
  const [searchText, setSearchText] = useState('');
  const [selection, setSelection] = useState<Member | null>(null);
  const [sort, setSort] = useState('latest');
  const closeMember = () => setSelection(null);
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'admin' | 'regular'>('regular');

  const { data: members = [], isLoading } = useQuery({
    queryKey: ['admin-members'],
    queryFn: async () => {
      const res = await fetch('/api/admin/members');
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? '목록 조회에 실패했습니다.');
      return body.members as Member[];
    },
  });

  const trimmedSearch = searchText.trim();
  const visibleMembers = members
    .filter((member) => (member.role === 'ADMIN') === (activeTab === 'admin'))
    .filter(
      (member) =>
        !trimmedSearch ||
        member.userId.includes(trimmedSearch) ||
        member.name.includes(trimmedSearch) ||
        member.email.includes(trimmedSearch),
    )
    .sort((a, b) => {
      if (sort === 'name') {
        const order = a.name.localeCompare(b.name, 'ko');
        if (order) return order;
      }
      const order =
        Date.parse(a.joinedAt) - Date.parse(b.joinedAt) || a.id - b.id;
      return sort === 'oldest' ? order : -order;
    });

  const adminCount = members.filter((member) => member.role === 'ADMIN').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-3xl text-amber-950">회원 관리</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/parishes"
            className="hover:bg-petal-50 flex items-center gap-1.5 rounded border border-amber-900/30 bg-white/40 px-4 py-2.5 text-base font-medium text-amber-950 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900">
            <Church aria-hidden="true" className="h-4 w-4 shrink-0" />
            본당 관리
          </Link>
          <button
            type="button"
            onClick={() => setIsAddMemberOpen(true)}
            className="flex items-center gap-1.5 rounded bg-red-900 px-4 py-2.5 text-base font-medium text-white transition hover:bg-red-800">
            <UserPlus className="h-4 w-4" />
            회원 추가하기
          </button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-amber-950" />
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="아이디, 이름 또는 이메일 검색"
          className="w-full rounded border border-amber-900/30 bg-white/40 py-2.5 pr-4 pl-9 text-base placeholder:text-amber-900/50 focus:ring-2 focus:ring-amber-900/20 focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap gap-2 border-b border-amber-900/20">
        <button
          type="button"
          onClick={() => setActiveTab('regular')}
          className={`border-b-2 px-4 py-3 text-base transition ${
            activeTab === 'regular'
              ? 'border-red-900 text-red-900'
              : 'border-transparent text-amber-800 hover:text-amber-950'
          }`}>
          일반회원 ({members.length - adminCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('admin')}
          className={`border-b-2 px-4 py-3 text-base transition ${
            activeTab === 'admin'
              ? 'border-red-900 text-red-900'
              : 'border-transparent text-amber-800 hover:text-amber-950'
          }`}>
          관리자 ({adminCount})
        </button>
      </div>

      <label className="flex w-fit items-center gap-2 text-amber-900">
        <ArrowDownWideNarrow aria-hidden="true" className="size-4" />
        정렬
        <select
          aria-label="회원 정렬"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="rounded border border-amber-900/30 bg-white px-3 py-2 text-base text-amber-950 focus:ring-2 focus:ring-amber-900/20 focus:outline-none">
          <option value="latest">최근 가입순</option>
          <option value="oldest">오래된 가입순</option>
          <option value="name">이름순 (가나다)</option>
        </select>
      </label>

      <MembersTable
        members={visibleMembers}
        isLoading={isLoading}
        emptyText={
          activeTab === 'admin' ? '관리자가 없습니다.' : '회원이 없습니다.'
        }
        onSelect={setSelection}
      />

      {selection && (
        <BorrowerDialog
          borrower={selection}
          initialTab="profile"
          onClose={closeMember}
          memberDetails={
            <MemberDetailModal
              member={selection}
              adminCount={adminCount}
              onClose={closeMember}
              onChanged={() => {
                for (const key of [
                  'admin-members',
                  'admin-loans',
                  'borrower-search',
                ]) {
                  void queryClient.invalidateQueries({ queryKey: [key] });
                }
              }}
            />
          }
        />
      )}

      {isAddMemberOpen && (
        <Modal title="회원 추가" onClose={() => setIsAddMemberOpen(false)}>
          <MemberRegisterForm
            byAdmin
            disableAutofill
            submitLabel="회원 등록"
            onSuccess={() => {
              setIsAddMemberOpen(false);
              void queryClient.invalidateQueries({
                queryKey: ['admin-members'],
              });
            }}
          />
        </Modal>
      )}
    </div>
  );
}
