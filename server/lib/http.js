import express from 'express';
import { config } from '../config/index.js';

const small = express.json({ limit: '1mb' });
// 사진 data URL을 여러 장 담는 요청만 큰 본문을 허용한다.
const large = express.json({ limit: '30mb' });
const LARGE_ROUTES = [/^\/field\/submissions$/, /^\/admin\/actions\/[^/]+\/complete$/];

export function jsonBody(req, res, next) {
  const isLarge = req.method === 'POST' && LARGE_ROUTES.some((re) => re.test(req.path));
  return (isLarge ? large : small)(req, res, next);
}

/** 첨부 파일 업로드용 원본 바이너리 본문 */
export const rawBody = express.raw({ type: 'application/octet-stream', limit: config.limits.attachmentBytes });

/** 쿼리 문자열 값을 문자열로만 받는다(배열·객체 방지). */
export function queryStrings(query, keys) {
  const out = {};
  for (const k of keys) {
    const v = query[k];
    out[k] = typeof v === 'string' ? v.trim() : '';
  }
  return out;
}
