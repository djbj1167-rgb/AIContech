import { Router } from 'express';
import { q } from '../db/index.js';
import { notFound } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { blobExists, getFile, readBlob } from '../services/storage.js';

export const filesRoutes = Router();

/**
 * 파일 접근 규칙
 * - 현장 접근 권한이 없으면 존재 여부도 알려 주지 않는다(404).
 * - 작업자는 자신이 접수한 건의 사진과 자신이 올린 파일만 볼 수 있다.
 */
function canRead(user, f) {
  if (!user.siteIds.has(f.site_id)) return false;
  if (user.role === 'admin') return true;
  if (f.uploader_id === user.id) return true;
  if (f.ref_type === 'submission') {
    const s = q.get('SELECT submitter_id FROM submissions WHERE id = ?', f.ref_id);
    return s?.submitter_id === user.id;
  }
  return false;
}

filesRoutes.get('/:id', requireAuth, (req, res) => {
  const f = getFile(req.params.id);
  if (!f || !canRead(req.user, f) || !blobExists(f.storage_key)) throw notFound('파일을 찾을 수 없습니다.');
  const download = req.query.download === '1';
  const name = f.original_name || `file-${f.id}`;
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Length', f.size);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // PDF는 항상 내려받기로 처리하고, 이미지는 화면에 바로 표시한다.
  const disposition = download || f.mime === 'application/pdf' ? 'attachment' : 'inline';
  res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.end(readBlob(f.storage_key));
});
