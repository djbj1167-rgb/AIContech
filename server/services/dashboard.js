// 관리자 현황: 현장별 결함 수·조치 상태와 선택한 현장의 3D 핀.
import { q } from '../db/index.js';
import { listSitesFor } from './sites.js';
import { adminSummary } from './submissions.js';

function summaries(siteId) {
  return q.all(
    `SELECT s.*, si.name AS site_name, u.name AS submitter_name FROM submissions s
       JOIN sites si ON si.id = s.site_id JOIN users u ON u.id = s.submitter_id
      WHERE s.site_id = ? ORDER BY s.created_at`,
    siteId,
  ).map(adminSummary);
}

export function dashboard(user, selectedSiteId) {
  const sites = listSitesFor(user);
  const bySite = new Map();
  const result = sites.map((site) => {
    const list = summaries(site.id);
    bySite.set(site.id, list);
    const levels = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, pending: 0 };
    for (const s of list) levels[s.effective?.level ?? 'pending']++;
    const act = { received: 0, inProgress: 0, completed: 0, overdue: 0 };
    for (const s of list) {
      if (!s.action) continue;
      if (s.action.status === 'received') act.received++;
      else if (s.action.status === 'in_progress') act.inProgress++;
      else act.completed++;
      if (s.action.overdue) act.overdue++;
    }
    return {
      ...site,
      total: list.length,
      levels,
      actions: act,
      stopped: list.filter((s) => s.stopped).length,
      needsReview: list.filter((s) => !s.reviewed && s.analysisStatus !== 'pending' && s.analysisStatus !== 'running').length,
    };
  });

  const selected = selectedSiteId && bySite.has(selectedSiteId) ? selectedSiteId : result[0]?.id ?? null;
  const pins = (bySite.get(selected) || []).map((s) => ({
    id: s.id,
    element: s.element,
    pos: s.pos,
    dir: s.dir,
    level: s.effective?.level ?? null,
    analysisStatus: s.analysisStatus,
    stopped: s.stopped,
    actionStatus: s.action?.status ?? null,
    overdue: Boolean(s.action?.overdue),
    sample: Boolean(s.sample),
  }));
  return { sites: result, selectedSiteId: selected, pins };
}
