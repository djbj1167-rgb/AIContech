import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config/index.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
db.exec(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql'), 'utf8'));

const cache = new Map();
const stmt = (sql) => {
  let s = cache.get(sql);
  if (!s) { s = db.prepare(sql); cache.set(sql, s); }
  return s;
};

/** 간단한 쿼리 도우미. 값은 항상 바인딩으로 전달한다. */
export const q = {
  get: (sql, ...p) => stmt(sql).get(...p),
  all: (sql, ...p) => stmt(sql).all(...p),
  run: (sql, ...p) => stmt(sql).run(...p),
};

let depth = 0;
/** 동기 트랜잭션. 중첩 호출은 바깥 트랜잭션에 합쳐진다. fn 안에서 await 하지 말 것. */
export function tx(fn) {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    depth--;
  }
}

/** 접두어와 일련번호로 읽기 쉬운 ID를 만든다. 예: F-0001 */
export function nextId(prefix, pad = 4) {
  const row = q.get(
    'INSERT INTO counters(name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1 RETURNING value',
    prefix,
  );
  return `${prefix}-${String(row.value).padStart(pad, '0')}`;
}

export const json = {
  parse(s, fallback = null) {
    if (s === null || s === undefined || s === '') return fallback;
    try { return JSON.parse(s); } catch { return fallback; }
  },
};

export function closeDb() {
  cache.clear();
  db.close();
}
