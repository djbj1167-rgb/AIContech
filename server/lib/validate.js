import { badRequest } from './errors.js';

const fail = (name, msg) => badRequest(`${name}: ${msg}`, 'validation', { field: name });

export function str(v, name, { min = 0, max = 500, required = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw fail(name, '값을 입력하세요.');
    return '';
  }
  if (typeof v !== 'string') throw fail(name, '문자열이어야 합니다.');
  const s = v.trim();
  if (required && !s) throw fail(name, '값을 입력하세요.');
  if (s.length < min) throw fail(name, `${min}자 이상 입력하세요.`);
  if (s.length > max) throw fail(name, `${max}자 이하로 입력하세요.`);
  return s;
}

export function int(v, name, { min = -Infinity, max = Infinity, required = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw fail(name, '값이 필요합니다.');
    return null;
  }
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (!Number.isInteger(n)) throw fail(name, '정수여야 합니다.');
  if (n < min || n > max) throw fail(name, `${min}~${max} 범위여야 합니다.`);
  return n;
}

export function oneOf(v, name, list, { required = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw fail(name, '값이 필요합니다.');
    return null;
  }
  if (!list.includes(v)) throw fail(name, `허용되지 않는 값입니다. (${list.join(', ')})`);
  return v;
}

export function dateStr(v, name, { required = false } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw fail(name, '날짜가 필요합니다.');
    return null;
  }
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw fail(name, 'YYYY-MM-DD 형식이어야 합니다.');
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw fail(name, '존재하지 않는 날짜입니다.');
  return v;
}

export function bool(v, name, { required = false } = {}) {
  if (v === undefined || v === null) {
    if (required) throw fail(name, '값이 필요합니다.');
    return false;
  }
  if (typeof v !== 'boolean') throw fail(name, 'true 또는 false여야 합니다.');
  return v;
}

export function vec3(v, name) {
  if (!Array.isArray(v) || v.length !== 3 || v.some((x) => typeof x !== 'number' || !Number.isFinite(x))) {
    throw fail(name, '숫자 3개 배열이어야 합니다.');
  }
  return v;
}

export function obj(v, name, { required = true } = {}) {
  if (v === undefined || v === null) {
    if (required) throw fail(name, '값이 필요합니다.');
    return {};
  }
  if (typeof v !== 'object' || Array.isArray(v)) throw fail(name, '객체여야 합니다.');
  return v;
}

/** LIKE 검색어에서 와일드카드를 이스케이프한다. 쿼리에서는 ESCAPE '\' 와 함께 쓴다. */
export const likeTerm = (s) => `%${String(s).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
