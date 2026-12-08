export function newUserIdError(value: string) {
  const userId = value.trim();
  if (userId.length < 4 || userId.length > 12) {
    return '아이디는 4~12자로 입력해주세요.';
  }
  if (userId !== userId.toLowerCase()) {
    return '아이디에 대문자를 사용할 수 없습니다.';
  }
}

export function userIdMatchPattern(userId: string) {
  const literal = userId.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  return '^' + literal + '$';
}
