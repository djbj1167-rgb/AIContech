import { badRequest } from '../lib/errors.js';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
}

/**
 * 쿠키 인증을 쓰는 상태 변경 요청은 JSON 또는 바이너리 본문만 허용한다.
 * 이 형식은 교차 출처 폼 전송으로 만들 수 없으므로 CSRF 방어선이 하나 더 생긴다.
 */
export function requireNonFormBody(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const len = Number(req.headers['content-length'] || 0);
  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (len === 0 && !type) return next();
  if (type.startsWith('application/json') || type.startsWith('application/octet-stream')) return next();
  return next(badRequest('지원하지 않는 요청 형식입니다.', 'unsupported_media_type'));
}
