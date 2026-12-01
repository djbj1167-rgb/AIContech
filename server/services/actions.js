// 시정 조치: 담당자·계획·기한 수정, 시작, 완료, 목록 필터.
import { config } from '../config/index.js';
import { q, tx } from '../db/index.js';
import { badRequest, conflict } from '../lib/errors.js';
import { decodeImageDataUrl } from '../lib/files.js';
import { dateStr, str } from '../lib/validate.js';
import { assertSiteAccess } from '../middleware/auth.js';
import { logEvent } from './history.js';
import { insertFileRow, removeBlobs, writeBlob } from './storage.js';
import { adminDetail, adminSummary, getSubmissionRow } from './submissions.js';

function loadAction(user, submissionId) {
  const row = getSubmissionRow(submissionId);
  assertSiteAccess(user, row.site_id);
  const action = q.get('SELECT * FROM actions WHERE submission_id = ?', submissionId);
  if (!action) throw badRequest('조치 정보를 찾을 수 없습니다.', 'no_action');
  return { row, action };
}

const extOfMime = (mime) => (mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg');

/** 담당자·조치 계획·기한을 저장하고 바뀐 항목을 이력에 남긴다. */
export function updateAction(user, submissionId, body) {
  const { row, action } = loadAction(user, submissionId);
  if (action.status === 'completed') throw conflict('완료된 조치는 수정할 수 없습니다.', 'action_completed');

  const next = {
    assignee: body.assignee === undefined ? action.assignee : str(body.assignee, '담당자', { max: 60 }) || null,
    plan: body.plan === undefined ? action.plan : str(body.plan, '조치 계획', { max: 2000 }) || null,
    due_date: body.dueDate === undefined ? action.due_date : dateStr(body.dueDate, '조치 기한'),
  };
  const changes = {};
  for (const k of Object.keys(next)) {
    if ((next[k] ?? null) !== (action[k] ?? null)) changes[k] = { from: action[k] ?? null, to: next[k] ?? null };
  }
  if (Object.keys(changes).length) {
    tx(() => {
      const now = Date.now();
      q.run('UPDATE actions SET assignee = ?, plan = ?, due_date = ?, updated_at = ? WHERE submission_id = ?', next.assignee, next.plan, next.due_date, now, submissionId);
      logEvent({ entity: 'submission', entityId: submissionId, siteId: row.site_id, event: 'action_updated', actorId: user.id, detail: changes });
    });
  }
  return adminDetail(user, submissionId);
}

export function startAction(user, submissionId) {
  const { row, action } = loadAction(user, submissionId);
  if (action.status === 'completed') throw conflict('이미 완료된 조치입니다.', 'action_completed');
  if (action.status === 'in_progress') return adminDetail(user, submissionId);
  tx(() => {
    const now = Date.now();
    q.run("UPDATE actions SET status = 'in_progress', started_at = ?, updated_at = ? WHERE submission_id = ?", now, now, submissionId);
    logEvent({ entity: 'submission', entityId: submissionId, siteId: row.site_id, event: 'action_started', actorId: user.id });
  });
  return adminDetail(user, submissionId);
}

/** 조치 완료. 조치 후 사진이 1장 이상 있어야 한다. 이미 완료된 건에 다시 요청하면 그대로 돌려준다. */
export function completeAction(user, submissionId, body) {
  const { row, action } = loadAction(user, submissionId);
  if (action.status === 'completed') return adminDetail(user, submissionId);

  const photos = Array.isArray(body.photos) ? body.photos : [];
  if (photos.length < 1) throw badRequest('조치 후 사진을 1장 이상 등록하세요.', 'after_photo_required');
  if (photos.length > config.limits.afterPhotos) throw badRequest(`조치 후 사진은 최대 ${config.limits.afterPhotos}장까지 등록할 수 있습니다.`, 'too_many_photos');
  const note = str(body.note, '조치 결과', { max: 1000 });
  const decoded = photos.map((p, i) => decodeImageDataUrl(p, config.limits.photoBytes, `조치 후 사진 ${i + 1}`));

  const written = [];
  try {
    for (const d of decoded) written.push({ ...d, blob: writeBlob(row.site_id, d.buf, d.mime) });
    tx(() => {
      const fresh = q.get('SELECT status FROM actions WHERE submission_id = ?', submissionId);
      if (fresh.status === 'completed') return;
      const now = Date.now();
      written.forEach((w, i) => insertFileRow({
        siteId: row.site_id, uploaderId: user.id, refType: 'action', refId: submissionId, category: 'after',
        name: `after-${i + 1}.${extOfMime(w.mime)}`, mime: w.mime, blob: w.blob,
      }));
      q.run("UPDATE actions SET status = 'completed', completed_at = ?, completion_note = ?, updated_at = ? WHERE submission_id = ?", now, note || null, now, submissionId);
      logEvent({ entity: 'submission', entityId: submissionId, siteId: row.site_id, event: 'action_completed', actorId: user.id, detail: { photos: written.length } });
    });
  } catch (e) {
    removeBlobs(written.map((w) => w.blob.storageKey));
    throw e;
  }
  return adminDetail(user, submissionId);
}

const GRADE_KEYS = ['pending', ...config.policy.risk.bands.map((b) => b.key)];

/** 조치 목록. status: received | in_progress | completed | overdue | active(미완료) */
export function listActions(siteIds, { status, grade } = {}) {
  if (!siteIds.length) return [];
  const rows = q.all(
    `SELECT s.*, si.name AS site_name, u.name AS submitter_name FROM submissions s
       JOIN sites si ON si.id = s.site_id JOIN users u ON u.id = s.submitter_id
      WHERE s.site_id IN (${siteIds.map(() => '?').join(',')}) ORDER BY s.created_at DESC LIMIT 1000`,
    ...siteIds,
  );
  const out = [];
  for (const row of rows) {
    const sum = adminSummary(row);
    const a = sum.action;
    if (!a) continue;
    if (status === 'overdue' && !a.overdue) continue;
    if (status === 'active' && a.status === 'completed') continue;
    if (['received', 'in_progress', 'completed'].includes(status) && a.status !== status) continue;
    const gradeKey = sum.effective?.grade?.key ?? 'pending';
    if (grade && GRADE_KEYS.includes(grade) && gradeKey !== grade) continue;
    out.push({ ...sum, gradeKey });
  }
  // 미완료 먼저, 기한이 빠른 순, 같으면 위험성 높은 순
  out.sort((x, y) => (x.action.status === 'completed') - (y.action.status === 'completed')
    || (x.action.dueDate || '9999-12-31').localeCompare(y.action.dueDate || '9999-12-31')
    || (y.effective?.score || 0) - (x.effective?.score || 0));
  return out;
}
