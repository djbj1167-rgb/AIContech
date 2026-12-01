import { q } from '../db/index.js';
import { MODELS } from '../config/models.js';
import { notFound } from '../lib/errors.js';
import { assertSiteAccess } from '../middleware/auth.js';

export const siteView = (s) => ({
  id: s.id,
  name: s.name,
  modelType: s.model_type,
  modelLabel: MODELS[s.model_type]?.label,
  modelVersion: s.model_version,
});

export function listSitesFor(user) {
  const ids = [...user.siteIds];
  if (!ids.length) return [];
  const marks = ids.map(() => '?').join(',');
  return q.all(`SELECT * FROM sites WHERE active = 1 AND id IN (${marks}) ORDER BY name`, ...ids).map(siteView);
}

export function getSite(id) {
  const s = q.get('SELECT * FROM sites WHERE id = ? AND active = 1', id);
  if (!s) throw notFound('현장을 찾을 수 없습니다.');
  return s;
}

/** 사용자 접근 가능 현장 ID 목록. siteId가 주어지면 접근 권한을 확인하고 그 현장만 반환한다. */
export function scopeSites(user, siteId) {
  if (siteId) {
    assertSiteAccess(user, siteId);
    return [siteId];
  }
  return [...user.siteIds];
}
