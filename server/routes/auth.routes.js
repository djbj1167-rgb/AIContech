import { Router } from 'express';
import { q } from '../db/index.js';
import { tooMany, unauthorized } from '../lib/errors.js';
import { DUMMY_HASH, verifyPassword } from '../lib/password.js';
import { str } from '../lib/validate.js';
import { clearSessionCookie, createSession, destroySession, requireAuth, setSessionCookie } from '../middleware/auth.js';
import { clearFailures, isBlocked, recordFailure } from '../middleware/rate-limit.js';
import { config } from '../config/index.js';
import { listSitesFor } from '../services/sites.js';

export const homeFor = (role) => (role === 'admin' ? '/admin' : '/field');

const userView = (u) => ({ id: u.id, loginId: u.login_id, name: u.name, company: u.company || '', role: u.role });

export const authRoutes = Router();

authRoutes.post('/login', (req, res) => {
  const loginId = str(req.body?.loginId, '아이디', { required: true, max: 60 });
  const password = str(req.body?.password, '비밀번호', { required: true, max: 200 });
  const ip = req.ip || 'unknown';
  if (isBlocked(ip, loginId)) throw tooMany('로그인 시도가 너무 많습니다. 15분 뒤 다시 시도하세요.');

  const user = q.get('SELECT * FROM users WHERE login_id = ? AND active = 1', loginId);
  // 계정이 없어도 같은 비용으로 해시를 비교해 응답 시간 차이로 계정 존재를 알 수 없게 한다.
  const ok = verifyPassword(password, user?.password_hash ?? DUMMY_HASH) && Boolean(user);
  if (!ok) {
    recordFailure(ip, loginId);
    throw unauthorized('아이디 또는 비밀번호가 올바르지 않습니다.');
  }
  clearFailures(ip, loginId);
  const token = createSession(user.id);
  setSessionCookie(res, token, config.sessionTtlMs);
  res.json({ user: userView(user), home: homeFor(user.role) });
});

authRoutes.post('/logout', (req, res) => {
  destroySession(req);
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRoutes.get('/me', requireAuth, (req, res) => {
  res.json({ user: userView(req.user), home: homeFor(req.user.role), sites: listSitesFor(req.user) });
});
