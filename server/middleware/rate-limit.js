// 로그인 시도 제한(메모리). 서버를 여러 대로 늘리면 공유 저장소로 바꿔야 한다.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;
const fails = new Map();

const key = (ip, loginId) => `${ip}|${String(loginId).toLowerCase()}`;

export function isBlocked(ip, loginId) {
  const e = fails.get(key(ip, loginId));
  if (!e) return false;
  if (Date.now() - e.first > WINDOW_MS) { fails.delete(key(ip, loginId)); return false; }
  return e.count >= MAX_FAILS;
}

export function recordFailure(ip, loginId) {
  const k = key(ip, loginId);
  const e = fails.get(k);
  if (!e || Date.now() - e.first > WINDOW_MS) fails.set(k, { first: Date.now(), count: 1 });
  else e.count++;
  if (fails.size > 5000) fails.clear();
}

export const clearFailures = (ip, loginId) => fails.delete(key(ip, loginId));
