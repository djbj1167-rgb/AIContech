import crypto from 'node:crypto';
import { q } from '../db/index.js';
import { config } from '../config/index.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export const COOKIE = 'fsp_sid';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

export function setSessionCookie(res, token, maxAgeMs) {
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
  if (config.cookieSecure) flags.push('Secure');
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; ${flags.join('; ')}`);
}

export function clearSessionCookie(res) {
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (config.cookieSecure) flags.push('Secure');
  res.setHeader('Set-Cookie', `${COOKIE}=; ${flags.join('; ')}`);
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  q.run('INSERT INTO sessions(token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)', sha(token), userId, now, now + config.sessionTtlMs);
  return token;
}

export function destroySession(req) {
  const token = readCookie(req, COOKIE);
  if (token) q.run('DELETE FROM sessions WHERE token_hash = ?', sha(token));
}

export function purgeExpiredSessions() {
  q.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
}

/** 요청의 세션에서 사용자를 읽어 req.user에 넣는다. 로그인하지 않았다면 req.user는 null이다. */
export function loadUser(req, res, next) {
  req.user = null;
  const token = readCookie(req, COOKIE);
  if (token) {
    const row = q.get(
      `SELECT u.id, u.login_id, u.name, u.company, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
      sha(token), Date.now(),
    );
    if (row) {
      const sites = q.all(
        'SELECT us.site_id FROM user_sites us JOIN sites s ON s.id = us.site_id WHERE us.user_id = ? AND s.active = 1',
        row.id,
      );
      req.user = { ...row, siteIds: new Set(sites.map((x) => x.site_id)) };
    }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

export const requireRole = (role) => (req, res, next) => {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== role) return next(forbidden('이 기능을 사용할 권한이 없습니다.', 'role_forbidden'));
  next();
};

/** 사용자가 해당 현장에 접근할 수 있는지 서버에서 확인한다. */
export function assertSiteAccess(user, siteId) {
  if (!user || !siteId || !user.siteIds.has(siteId)) {
    throw forbidden('이 현장에 접근할 권한이 없습니다.', 'site_forbidden');
  }
}

/** HTML 페이지용 게이트. 권한이 없으면 JSON 대신 로그인 페이지로 보낸다. */
export const pageGate = (role) => (req, res, next) => {
  if (!req.user) return res.redirect(302, '/login');
  if (req.user.role !== role) return res.redirect(302, req.user.role === 'admin' ? '/admin' : '/field');
  next();
};
