// 국토교통부 「전국 교량 및 터널 현황정보」 Open API 중계 (Express)
// - 인증키는 환경변수 BTI_SERVICE_KEY 에서만 읽습니다. 코드/깃허브에 키를 넣지 마세요.
// - 브라우저는 /api/bti?... 로 호출하고, 이 라우트가 apis.data.go.kr 로 대신 요청합니다 (CORS 우회 + 키 숨김).
// - 로그인한 사용자만 호출할 수 있고(일일 호출 한도 보호), 같은 요청은 서버 메모리에 1시간 캐시합니다.
//
// 요청 예)
//   /api/bti?op=bridge&manType=2&manOwn=11&page=1     서울시(지자체) 관리 교량 1쪽
//   /api/bti?op=tunnel&manType=1&page=2               국토청 관리 터널 2쪽
// 파라미터
//   op       bridge | tunnel                (필수)
//   year     기준연도 (기본 2025)
//   page     쪽 번호 (기본 1)
//   rows     한 쪽 결과 수 (교량 기본 1000, 터널 기본 500, 최대 1000)
//   manType  기관구분1 (1=국토청 등 국가, 2=지자체, 3=기타·민자 등)
//   manOwn   기관구분2 (지자체 시도 코드: 11 서울, 26 부산 … 50 제주)
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

const BASE = 'https://apis.data.go.kr/1613000/btiData';
const OPS = { bridge: 'getBrdgList', tunnel: 'getTunlList' };
const CACHE_MS = 3600e3;
const CACHE_MAX = 300;
const cache = new Map(); // 쿼리 문자열 → { at, text }

const int = (v, def, min, max) => {
  const n = parseInt(v ?? '', 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const one = (v) => (Array.isArray(v) ? v[0] : v);

export const btiRoutes = Router();

btiRoutes.get('/', requireAuth, async (req, res) => {
  const key = (process.env.BTI_SERVICE_KEY || '').trim();
  if (!key) return res.status(500).json({ error: 'BTI_SERVICE_KEY 환경변수가 설정되지 않았습니다' });

  const q = req.query;
  const op = OPS[one(q.op)];
  if (!op) return res.status(400).json({ error: 'op 는 bridge 또는 tunnel 이어야 합니다' });

  const params = new URLSearchParams({
    responseType: 'json',
    hyear: String(int(one(q.year), 2025, 2000, 2100)),
    pageNo: String(int(one(q.page), 1, 1, 10000)),
    numOfRows: String(int(one(q.rows), op === 'getTunlList' ? 500 : 1000, 1, 1000)),
  });
  for (const k of ['manType', 'manOwn', 'manManage', 'roadType']) {
    const v = one(q[k]);
    if (typeof v === 'string' && /^\d{1,5}$/.test(v)) params.set(k, v);
  }

  // 키는 캐시 키에 넣지 않는다.
  const cacheKey = `${op}?${params}`;
  const hit = cache.get(cacheKey);
  res.setHeader('Cache-Control', 'private, max-age=600');
  res.type('application/json; charset=utf-8');
  if (hit && Date.now() - hit.at < CACHE_MS) return res.send(hit.text);

  try {
    params.set('serviceKey', key);
    const r = await fetch(`${BASE}/${op}?${params}`, { signal: AbortSignal.timeout(30000) });
    const text = await r.text();
    if (r.ok) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
      cache.set(cacheKey, { at: Date.now(), text });
    }
    return res.status(r.status).send(text);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: '공공데이터포털 연결 실패', detail: String(e) });
  }
});
