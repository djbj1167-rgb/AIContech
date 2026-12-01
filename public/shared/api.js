// 서버 API 호출. 오류 응답은 ApiError로 던지고, 로그인이 풀리면 로그인 화면으로 보낸다.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(method, url, { body, rawBody } = {}) {
  const headers = {};
  let payload;
  if (rawBody !== undefined) {
    headers['content-type'] = 'application/octet-stream';
    payload = rawBody;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'network', '서버에 연결할 수 없습니다. 네트워크를 확인하세요.');
  }
  if (res.status === 401 && !url.startsWith('/api/auth/login')) {
    location.href = '/login';
    throw new ApiError(401, 'unauthorized', '로그인이 필요합니다.');
  }
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = null; } }
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(res.status, e?.code || 'error', e?.message || `요청에 실패했습니다. (${res.status})`, e?.details);
  }
  return data;
}

export const get = (url) => request('GET', url);
export const post = (url, body) => request('POST', url, { body: body ?? {} });
export const put = (url, body) => request('PUT', url, { body: body ?? {} });
export const patch = (url, body) => request('PATCH', url, { body: body ?? {} });
export const del = (url) => request('DELETE', url);
export const postRaw = (url, file) => request('POST', url, { rawBody: file });

/** 빈 값을 뺀 쿼리 문자열. 예: qs({ a: 1, b: '' }) → '?a=1' */
export function qs(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}
