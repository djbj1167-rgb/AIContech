// 국토교통부 「전국 교량 및 터널 현황정보」 브라우저용 클라이언트 (ES Module, 의존성 없음)
// 사용:
//   import { fetchRegion, REGIONS } from './bti-client.js';
//   const list = await fetchRegion('11');                         // 서울 지자체 관리 교량·터널
//   const all  = await fetchRegion('42', { includeNational: true, onProgress: p => console.log(p) });

export const REGIONS = [
  ['11', '서울'], ['26', '부산'], ['27', '대구'], ['28', '인천'], ['29', '광주'], ['30', '대전'],
  ['31', '울산'], ['36', '세종'], ['41', '경기'], ['42', '강원'], ['43', '충북'], ['44', '충남'],
  ['45', '전북'], ['46', '전남'], ['47', '경북'], ['48', '경남'], ['50', '제주'],
];

/** 시설물안전법 안전등급 설명 */
export const GRADE_DESC = {
  A: '우수 — 문제점이 없는 최상의 상태',
  B: '양호 — 경미한 결함, 기능에 지장 없음',
  C: '보통 — 경미한 결함, 보수 필요',
  D: '미흡 — 주요부재 결함, 긴급 보수·보강 필요, 사용제한 여부 판단',
  E: '불량 — 심각한 결함, 즉각 사용금지 및 보강·개축 필요',
};
export const GRADE_COLOR = { A: '#16a34a', B: '#2563eb', C: '#e19a0b', D: '#dc2626', E: '#9f1239', N: '#9ca3af' };
export const CATEGORY_NAME = { bridge: '교량', overpass: '고가차도', tunnel: '도로터널', underpass: '지하차도' };

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };

/** API 원본 항목 → 화면용 객체 */
export function normalize(x, isTunnel) {
  const name = (x.facilName || '').trim();
  const g = (x.grade || '').trim().toUpperCase();
  const lat = num(x.sLatitude), lng = num(x.sLongitude), lat2 = num(x.eLatitude), lng2 = num(x.eLongitude);
  return {
    name,
    category: isTunnel ? (/지하차도/.test(x.tunlType || '') ? 'underpass' : 'tunnel') : (/고가/.test(name) ? 'overpass' : 'bridge'),
    sido: (x.sidoNm || '').trim(),
    sgg: (x.sggNm || '').trim(),
    address: (x.juso || '').trim(),
    roadType: (x.roadTypeNm || '').trim(),
    road: /특별|광역/.test(x.roadNm || '') ? '' : (x.roadNm || '').trim(),
    lat: lat && lat2 ? (lat + lat2) / 2 : lat,     // 시점·종점 중앙
    lng: lng && lng2 ? (lng + lng2) / 2 : lng,
    start: lat && lng ? [lng, lat] : null,
    end: lat2 && lng2 ? [lng2, lat2] : null,
    length: num(x.length), width: num(x.totWidth), height: num(x.height), lanes: x.lineNum || null,
    structure: isTunnel ? (x.tunlType || '') : (x.superstNm || ''),
    openYear: +x.openYear || null,
    checkDate: x.checkDate || '',
    checkType: x.checkType || '',
    grade: /^[A-E]$/.test(g) ? g : 'N',            // N = 등급 미등록
    seismic: x.sedesign || '', seismicOk: x.sedesignYn === 'Y',
    designLoad: x.designNm || '', allowLoad: num(x.alowPass), passHeight: num(x.passHgt),
    repairs: x.consRecord || '',
    classType: x.special === '01' ? '1종' : x.special === '02' ? '2종' : x.special === '03' ? '3종' : '',
    org: (x.orgmNm || '').trim(), orgTel: x.orgmTel || '',
    baseDate: x.wrtDt || '',
    raw: x,
  };
}

const cache = new Map();

async function getPage(endpoint, params) {
  const url = `${endpoint}?${new URLSearchParams(params)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const b = j?.response?.body;
  if (!b) throw new Error(j?.response?.header?.resultMsg || j?.error || '응답 형식 오류');
  let it = b.items;
  if (it && it.item) it = it.item;
  return { items: Array.isArray(it) ? it : it ? [it] : [], total: +b.totalCount || 0 };
}

/** 조건에 맞는 모든 쪽을 받아 원본 배열로 반환 (4쪽씩 병렬, 결과 캐시) */
export async function fetchAll(op, query = {}, { endpoint = '/api/bti', year = 2025, onPage } = {}) {
  const key = JSON.stringify([endpoint, op, year, query]);
  if (cache.has(key)) return cache.get(key);
  const base = { op, year, ...query };
  const first = await getPage(endpoint, { ...base, page: 1 });
  const all = [...first.items];
  const pages = Math.ceil(first.total / (first.items.length || 1));
  onPage?.(1, pages);
  for (let p = 2; p <= pages; p += 4) {
    const batch = [];
    for (let k = p; k < Math.min(p + 4, pages + 1); k++) batch.push(getPage(endpoint, { ...base, page: k }).then((x) => x.items).catch(() => []));
    (await Promise.all(batch)).forEach((a) => all.push(...a));
    onPage?.(Math.min(p + 3, pages), pages);
  }
  cache.set(key, all);
  return all;
}

/**
 * 시도 하나의 교량·터널을 받아 정규화된 배열로 반환
 * @param {string} code  시도 코드 (REGIONS 참고)
 * @param {object} opt   includeNational: 국도·고속도로 등 국가/기타 관리 시설 포함(첫 조회 느림)
 *                       endpoint: 중계 주소 (기본 /api/bti), year: 기준연도, onProgress({done,total,page,pages})
 */
export async function fetchRegion(code, opt = {}) {
  const region = REGIONS.find((r) => r[0] === code);
  if (!region) throw new Error('알 수 없는 시도 코드: ' + code);
  const prefix = region[1].slice(0, 2);
  const jobs = [
    ['bridge', { manType: 2, manOwn: code }, false],
    ['tunnel', { manType: 2, manOwn: code }, true],
  ];
  if (opt.includeNational) {
    // 국가·기타 관리 시설은 시도 필터가 없어 전국을 받은 뒤 시도명으로 거릅니다 (한 번 받으면 캐시)
    jobs.push(['bridge', { manType: 1 }, false], ['bridge', { manType: 3 }, false], ['tunnel', { manType: 1 }, true], ['tunnel', { manType: 3 }, true]);
  }
  const seen = new Set();
  const out = [];
  for (let i = 0; i < jobs.length; i++) {
    const [op, q, isT] = jobs[i];
    const items = await fetchAll(op, q, { ...opt, onPage: (page, pages) => opt.onProgress?.({ done: i, total: jobs.length, page, pages }) });
    for (const x of items) {
      if (!(x.sidoNm || '').startsWith(prefix)) continue;
      const d = normalize(x, isT);
      const k = d.category + d.name + d.lat + d.lng;
      if (!d.name || seen.has(k)) continue;
      seen.add(k);
      out.push(d);
    }
  }
  return out;
}

/** 등급 낮은 순 → 준공 오래된 순 정렬 (점검 우선순위 보기용) */
export function sortByRisk(list) {
  const o = { E: 0, D: 1, C: 2, B: 3, A: 4, N: 5 };
  return [...list].sort((a, b) => o[a.grade] - o[b.grade] || (a.openYear || 9999) - (b.openYear || 9999));
}
