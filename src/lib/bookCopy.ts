export const LIBRARY_NAME = '광주가톨릭평생교육원';

export function recentRegistrationStart() {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
}

export function buildCallNumber(
  categoryCode: string | null,
  authorCode: string | null,
) {
  return [categoryCode, authorCode].filter(Boolean).join(' ');
}

export const BOOK_COPY_STATUS_STYLE: Record<string, string> = {
  대여가능: 'bg-green-100 text-green-800',
  대여중: 'bg-orange-100 text-orange-800',
  분실: 'bg-purple-100 text-purple-800',
  폐기: 'bg-gray-200 text-gray-700',
};
