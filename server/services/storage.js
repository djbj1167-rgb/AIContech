import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/index.js';
import { q } from '../db/index.js';
import { extOf } from '../lib/files.js';

// Cloudflare Workers(Durable Object)에는 디스크가 없으므로 파일 본문을 SQLite의 blob_chunks 표에 1MB 조각으로 나눠 저장한다.
const cf = Boolean(globalThis.__CF);
const CHUNK = 1024 * 1024;
const root = path.resolve(config.storageDir);
if (cf) {
  q.run('CREATE TABLE IF NOT EXISTS blob_chunks (storage_key TEXT NOT NULL, idx INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (storage_key, idx))');
} else {
  fs.mkdirSync(root, { recursive: true });
}

const resolveKey = (key) => {
  const full = path.resolve(root, key);
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error('잘못된 저장 경로');
  return full;
};

/** 파일 본문을 디스크에 쓴다. DB 행은 insertFileRow로 따로 기록한다. */
export function writeBlob(siteId, buf, mime) {
  const month = new Date().toISOString().slice(0, 7);
  const key = path.posix.join(siteId, month, `${crypto.randomUUID()}.${extOf(mime)}`);
  if (cf) {
    for (let off = 0, idx = 0; off < buf.length; off += CHUNK, idx++) {
      const part = buf.subarray(off, off + CHUNK);
      q.run('INSERT INTO blob_chunks(storage_key, idx, data) VALUES (?,?,?)', key, idx, part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength));
    }
  } else {
    const full = resolveKey(key);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buf, { flag: 'wx' });
  }
  return { storageKey: key, sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length };
}

export function removeBlobs(keys) {
  if (cf) {
    for (const k of keys) q.run('DELETE FROM blob_chunks WHERE storage_key = ?', k);
    return;
  }
  for (const k of keys) {
    try { fs.unlinkSync(resolveKey(k)); } catch { /* 이미 없으면 무시 */ }
  }
}

export const readBlob = (key) => (cf
  ? Buffer.concat(q.all('SELECT data FROM blob_chunks WHERE storage_key = ? ORDER BY idx', key).map((r) => Buffer.from(r.data)))
  : fs.readFileSync(resolveKey(key)));
export const blobExists = (key) => (cf
  ? Boolean(q.get('SELECT 1 AS ok FROM blob_chunks WHERE storage_key = ? LIMIT 1', key))
  : fs.existsSync(resolveKey(key)));

export function insertFileRow({ siteId, uploaderId, refType, refId, itemId = null, category = null, name, mime, blob }) {
  const id = crypto.randomUUID();
  q.run(
    `INSERT INTO files(id, site_id, uploader_id, ref_type, ref_id, item_id, category, original_name, mime, size, sha256, storage_key, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, siteId, uploaderId, refType, refId, itemId, category, name ?? null, mime, blob.size, blob.sha256, blob.storageKey, Date.now(),
  );
  return id;
}

export const getFile = (id) => q.get('SELECT * FROM files WHERE id = ?', id);

export const fileView = (f) => ({
  id: f.id,
  name: f.original_name,
  mime: f.mime,
  size: f.size,
  category: f.category,
  itemId: f.item_id,
  url: `/api/files/${f.id}`,
  createdAt: f.created_at,
});

export function listFiles(refType, refId, category) {
  const rows = category
    ? q.all('SELECT * FROM files WHERE ref_type = ? AND ref_id = ? AND category = ? ORDER BY created_at, id', refType, refId, category)
    : q.all('SELECT * FROM files WHERE ref_type = ? AND ref_id = ? ORDER BY created_at, id', refType, refId);
  return rows;
}
