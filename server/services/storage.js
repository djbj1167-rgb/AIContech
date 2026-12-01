import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/index.js';
import { q } from '../db/index.js';
import { extOf } from '../lib/files.js';

const root = path.resolve(config.storageDir);
fs.mkdirSync(root, { recursive: true });

const resolveKey = (key) => {
  const full = path.resolve(root, key);
  if (full !== root && !full.startsWith(root + path.sep)) throw new Error('잘못된 저장 경로');
  return full;
};

/** 파일 본문을 디스크에 쓴다. DB 행은 insertFileRow로 따로 기록한다. */
export function writeBlob(siteId, buf, mime) {
  const month = new Date().toISOString().slice(0, 7);
  const key = path.posix.join(siteId, month, `${crypto.randomUUID()}.${extOf(mime)}`);
  const full = resolveKey(key);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buf, { flag: 'wx' });
  return { storageKey: key, sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length };
}

export function removeBlobs(keys) {
  for (const k of keys) {
    try { fs.unlinkSync(resolveKey(k)); } catch { /* 이미 없으면 무시 */ }
  }
}

export const readBlob = (key) => fs.readFileSync(resolveKey(key));
export const blobExists = (key) => fs.existsSync(resolveKey(key));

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
