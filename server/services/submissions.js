// 현장 접수: 생성, 조회, 목록. 분석·검토·조치·작업 중지는 같은 접수 ID로 연결된다.
import { MODELS } from '../config/models.js';
import { config } from '../config/index.js';
import { q, tx, nextId, json } from '../db/index.js';
import { badRequest, notFound } from '../lib/errors.js';
import { decodeImageDataUrl } from '../lib/files.js';
import { DAY, dueEndMs } from '../lib/time.js';
import { likeTerm, str, vec3 } from '../lib/validate.js';
import { assertSiteAccess } from '../middleware/auth.js';
import { enqueueAnalysis } from './ai/index.js';
import { listHistory, logEvent } from './history.js';
import { POLICY_VERSION, bandOf, canStopWork, suggestDueDate } from './risk.js';
import { getSite } from './sites.js';
import { fileView, insertFileRow, listFiles, removeBlobs, writeBlob } from './storage.js';

export const ANALYSIS_LABELS = {
  pending: '분석 대기',
  running: '분석 중',
  done: '분석 완료',
  failed: '분석 실패',
  insufficient: '추가 정보 필요',
};

/* ---------------- 생성 ---------------- */

function validateLocation(site, body) {
  const model = MODELS[site.model_type];
  const element = str(body.element, '부재', { required: true, max: 60 });
  if (!model.elements.includes(element)) throw badRequest('선택한 부재가 이 현장의 3D 모델에 없습니다.', 'invalid_element');
  const pos = vec3(body.pos, '좌표');
  const dir = vec3(body.dir, '표면 방향');
  const tol = 0.5;
  for (const [i, axis] of ['x', 'y', 'z'].entries()) {
    const [lo, hi] = model.bounds[axis];
    if (pos[i] < lo - tol || pos[i] > hi + tol) throw badRequest('선택한 위치가 3D 모델 범위를 벗어났습니다.', 'invalid_position');
  }
  const len = Math.hypot(...dir);
  if (len < 0.9 || len > 1.1) throw badRequest('표면 방향 값이 올바르지 않습니다.', 'invalid_direction');
  return { element, pos, dir };
}

/** 접수를 저장하고 분석을 큐에 넣는다. 같은 client_request_id로 다시 호출하면 기존 접수를 돌려준다. */
export function createSubmission(user, body) {
  const siteId = str(body.siteId, '현장', { required: true, max: 40 });
  assertSiteAccess(user, siteId);
  const site = getSite(siteId);

  const clientRequestId = str(body.clientRequestId, '요청 ID', { required: true, max: 64 });
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(clientRequestId)) throw badRequest('요청 ID 형식이 올바르지 않습니다.', 'validation');

  const existing = q.get('SELECT id FROM submissions WHERE submitter_id = ? AND client_request_id = ?', user.id, clientRequestId);
  if (existing) return { id: existing.id, duplicate: true };

  const loc = validateLocation(site, body);
  const locationDesc = str(body.locationDesc, '위치 설명', { max: 200 });
  const note = str(body.note, '메모', { max: 1000 });

  if (!Array.isArray(body.photos) || body.photos.length < 1) throw badRequest('현장 사진을 1장 이상 첨부하세요.', 'photo_required');
  if (body.photos.length > config.limits.submissionPhotos) throw badRequest(`사진은 최대 ${config.limits.submissionPhotos}장까지 첨부할 수 있습니다.`, 'too_many_photos');
  const decoded = body.photos.map((p, i) => decodeImageDataUrl(p, config.limits.photoBytes, `사진 ${i + 1}`));

  const written = [];
  try {
    for (const d of decoded) written.push({ ...d, blob: writeBlob(siteId, d.buf, d.mime) });
    const id = tx(() => {
      const newId = nextId('F');
      const now = Date.now();
      q.run(
        `INSERT INTO submissions(id, site_id, submitter_id, client_request_id, model_type, model_version, element,
                                 pos_x, pos_y, pos_z, dir_x, dir_y, dir_z, location_desc, note, analysis_status, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)`,
        newId, siteId, user.id, clientRequestId, site.model_type, site.model_version, loc.element,
        ...loc.pos, ...loc.dir, locationDesc || null, note || null, now, now,
      );
      q.run('INSERT INTO actions(submission_id, status, created_at, updated_at) VALUES (?,?,?,?)', newId, 'received', now, now);
      written.forEach((w, i) => insertFileRow({
        siteId, uploaderId: user.id, refType: 'submission', refId: newId, category: 'site_photo',
        name: `site-${i + 1}.${w.mime === 'image/png' ? 'png' : w.mime === 'image/webp' ? 'webp' : 'jpg'}`, mime: w.mime, blob: w.blob,
      }));
      logEvent({ entity: 'submission', entityId: newId, siteId, event: 'submitted', actorId: user.id, detail: { photos: written.length, element: loc.element } });
      return newId;
    });
    enqueueAnalysis(id);
    return { id, duplicate: false };
  } catch (e) {
    removeBlobs(written.map((w) => w.blob.storageKey));
    throw e;
  }
}

/* ---------------- 묶음 로딩 ---------------- */

const latestValidAi = (id) => q.get("SELECT * FROM ai_results WHERE submission_id = ? AND status = 'done' ORDER BY attempt DESC LIMIT 1", id);
const latestAttempt = (id) => q.get('SELECT * FROM ai_results WHERE submission_id = ? ORDER BY attempt DESC LIMIT 1', id);
const latestReview = (id) => q.get('SELECT r.*, u.name AS reviewer_name FROM reviews r JOIN users u ON u.id = r.reviewer_id WHERE r.submission_id = ? ORDER BY r.id DESC LIMIT 1', id);

export function loadBundle(row) {
  return {
    sub: row,
    ai: latestValidAi(row.id),
    last: latestAttempt(row.id),
    review: latestReview(row.id),
    action: q.get('SELECT * FROM actions WHERE submission_id = ?', row.id),
    stop: q.get('SELECT w.*, u.name AS actor_name FROM work_stops w JOIN users u ON u.id = w.actor_id WHERE w.submission_id = ?', row.id),
  };
}

export function getSubmissionRow(id) {
  const row = q.get('SELECT s.*, si.name AS site_name, u.name AS submitter_name FROM submissions s JOIN sites si ON si.id = s.site_id JOIN users u ON u.id = s.submitter_id WHERE s.id = ?', id);
  if (!row) throw notFound('접수를 찾을 수 없습니다.');
  return row;
}

/* ---------------- 값 계산 ---------------- */

/** 현재 유효한 판정. 관리자 검토가 있으면 그 값, 없으면 AI 값, 둘 다 없으면 null */
export function effectiveOf({ ai, review }) {
  if (review) {
    return {
      source: 'review', type: review.final_type, level: review.final_level,
      likelihood: review.final_likelihood, severity: review.final_severity, score: review.final_score,
    };
  }
  if (ai) return { source: 'ai', type: ai.defect_type, level: ai.level, likelihood: ai.likelihood, severity: ai.severity, score: ai.risk_score };
  return null;
}

const gradeView = (score) => {
  const b = bandOf(score);
  return b ? { key: b.key, label: b.label, color: b.color } : null;
};

export function actionView(a) {
  if (!a) return null;
  const dueEnd = a.due_date ? dueEndMs(a.due_date) : null;
  const open = a.status !== 'completed';
  const now = Date.now();
  return {
    status: a.status,
    assignee: a.assignee || '',
    plan: a.plan || '',
    dueDate: a.due_date || null,
    overdue: Boolean(open && dueEnd && now > dueEnd),
    daysLeft: open && dueEnd ? Math.ceil((dueEnd - now) / DAY) : null,
    completedLate: Boolean(!open && dueEnd && a.completed_at > dueEnd),
    startedAt: a.started_at,
    completedAt: a.completed_at,
    completionNote: a.completion_note || '',
    updatedAt: a.updated_at,
  };
}

export const stopView = (w, { admin = false } = {}) => (w ? {
  status: w.status, reason: w.reason, at: w.created_at, score: w.score,
  ...(admin ? { actorName: w.actor_name } : {}),
} : null);

const safeJson = (s) => json.parse(s, null);

export function aiView(r, { admin = false } = {}) {
  if (!r) return null;
  const base = {
    id: r.id, attempt: r.attempt, status: r.status, provider: r.provider, model: r.model, isTest: Boolean(r.is_test),
    defectType: r.defect_type, level: r.level, likelihood: r.likelihood, severity: r.severity, score: r.risk_score,
    grade: gradeView(r.risk_score), rationale: r.rationale, uncertainty: r.uncertainty,
    evidenceGaps: json.parse(r.evidence_gaps, []), createdAt: r.created_at, finishedAt: r.finished_at,
  };
  if (!admin) return base;
  return {
    ...base, promptVersion: r.prompt_version, policyVersion: r.policy_version, errorCode: r.error_code,
    errorMessage: r.error_message, original: safeJson(r.raw_output) ?? r.raw_output,
  };
}

export const reviewView = (r) => (r ? {
  id: r.id, aiResultId: r.ai_result_id, reviewerName: r.reviewer_name, type: r.final_type, level: r.final_level,
  likelihood: r.final_likelihood, severity: r.final_severity, score: r.final_score, grade: gradeView(r.final_score),
  corrected: Boolean(r.corrected), reason: r.reason || '', policyVersion: r.policy_version, createdAt: r.created_at,
} : null);

/** 작업 중지 가능 여부와 불가 사유 */
export function stopEligibility(b) {
  if (b.stop) return { allowed: false, reason: 'already_stopped', message: '이미 작업 중지가 기록되었습니다.' };
  if (!b.ai) return { allowed: false, reason: 'no_valid_ai', message: '유효한 AI 위험성 점수가 없어 작업 중지를 확정할 수 없습니다.' };
  if (!canStopWork(b.ai.risk_score)) {
    return { allowed: false, reason: 'below_threshold', message: `AI 위험성 점수 ${b.ai.risk_score}점은 작업 중지 기준(${config.policy.risk.stopWorkMinScore}점) 미만입니다.` };
  }
  return { allowed: true, reason: null, message: '' };
}

function photosOf(id) {
  return listFiles('submission', id).map(fileView);
}

const sampleOf = (s) => (s.is_sample ? safeJson(s.sample_ref) : null);

function baseView(b) {
  const s = b.sub;
  return {
    id: s.id,
    siteId: s.site_id,
    siteName: s.site_name,
    modelType: s.model_type,
    modelVersion: s.model_version,
    element: s.element,
    pos: [s.pos_x, s.pos_y, s.pos_z],
    dir: [s.dir_x, s.dir_y, s.dir_z],
    locationDesc: s.location_desc || '',
    createdAt: s.created_at,
    analysisStatus: s.analysis_status,
    analysisLabel: ANALYSIS_LABELS[s.analysis_status],
    sample: sampleOf(s),
  };
}

const effView = (e) => (e ? { ...e, grade: gradeView(e.score) } : null);

/* ---------------- 작업자용 ---------------- */

export function fieldSummary(row) {
  const b = loadBundle(row);
  const eff = effectiveOf(b);
  return {
    ...baseView(b),
    photoCount: q.get("SELECT COUNT(*) AS n FROM files WHERE ref_type = 'submission' AND ref_id = ?", row.id).n,
    effective: effView(eff),
    reviewed: Boolean(b.review),
    stopped: Boolean(b.stop),
    action: b.action ? { status: b.action.status, overdue: actionView(b.action).overdue } : null,
  };
}

export function listForField(user) {
  const rows = q.all(
    `SELECT s.*, si.name AS site_name, u.name AS submitter_name FROM submissions s
       JOIN sites si ON si.id = s.site_id JOIN users u ON u.id = s.submitter_id
      WHERE s.submitter_id = ? ORDER BY s.created_at DESC LIMIT 200`,
    user.id,
  );
  return rows.filter((r) => user.siteIds.has(r.site_id)).map(fieldSummary);
}

/** 작업자는 자신이 접수한 건만, 그리고 접근 권한이 있는 현장의 건만 볼 수 있다. */
export function fieldDetail(user, id) {
  const row = q.get('SELECT s.*, si.name AS site_name, u.name AS submitter_name FROM submissions s JOIN sites si ON si.id = s.site_id JOIN users u ON u.id = s.submitter_id WHERE s.id = ?', id);
  if (!row || row.submitter_id !== user.id || !user.siteIds.has(row.site_id)) throw notFound('접수를 찾을 수 없습니다.');
  const b = loadBundle(row);
  const eff = effectiveOf(b);
  const visibleEvents = ['submitted', 'analysis_done', 'analysis_failed', 'analysis_insufficient', 'reviewed', 'work_stopped', 'action_started', 'action_completed'];
  return {
    ...baseView(b),
    note: row.note || '',
    photos: photosOf(id),
    analysis: {
      status: row.analysis_status,
      label: ANALYSIS_LABELS[row.analysis_status],
      result: b.ai ? (({ defectType, level, likelihood, severity, score, grade, rationale, isTest }) => ({ defectType, level, likelihood, severity, score, grade, rationale, isTest }))(aiView(b.ai)) : null,
      evidenceGaps: row.analysis_status === 'insufficient' && b.last ? json.parse(b.last.evidence_gaps, []) : [],
    },
    effective: effView(eff),
    reviewed: Boolean(b.review),
    stop: stopView(b.stop),
    action: b.action ? (({ status, dueDate, overdue, completedAt }) => ({ status, dueDate, overdue, completedAt }))(actionView(b.action)) : null,
    timeline: listHistory('submission', id).filter((h) => visibleEvents.includes(h.event)).map((h) => ({ event: h.event, at: h.at })),
  };
}

/* ---------------- 관리자용 ---------------- */

export function adminSummary(row) {
  const b = loadBundle(row);
  const eff = effectiveOf(b);
  const act = actionView(b.action);
  return {
    ...baseView(b),
    submitterName: row.submitter_name,
    photoCount: q.get("SELECT COUNT(*) AS n FROM files WHERE ref_type = 'submission' AND ref_id = ?", row.id).n,
    ai: b.ai ? { type: b.ai.defect_type, level: b.ai.level, score: b.ai.risk_score, grade: gradeView(b.ai.risk_score), isTest: Boolean(b.ai.is_test) } : null,
    effective: effView(eff),
    reviewed: Boolean(b.review),
    stopped: Boolean(b.stop),
    stopEligible: stopEligibility(b).allowed,
    action: act,
  };
}

export function listForAdmin(siteIds, f = {}) {
  if (!siteIds.length) return [];
  const where = [`s.site_id IN (${siteIds.map(() => '?').join(',')})`];
  const params = [...siteIds];
  if (f.analysis) { where.push('s.analysis_status = ?'); params.push(f.analysis); }
  if (f.q) {
    where.push("(s.id LIKE ? ESCAPE '\\' OR s.element LIKE ? ESCAPE '\\' OR s.location_desc LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')");
    const t = likeTerm(f.q);
    params.push(t, t, t, t);
  }
  if (f.review === 'pending') where.push('NOT EXISTS (SELECT 1 FROM reviews r WHERE r.submission_id = s.id)');
  if (f.review === 'reviewed') where.push('EXISTS (SELECT 1 FROM reviews r WHERE r.submission_id = s.id)');
  if (f.stop === 'stopped') where.push('EXISTS (SELECT 1 FROM work_stops w WHERE w.submission_id = s.id)');
  if (f.stop === 'none') where.push('NOT EXISTS (SELECT 1 FROM work_stops w WHERE w.submission_id = s.id)');
  const rows = q.all(
    `SELECT s.*, si.name AS site_name, u.name AS submitter_name FROM submissions s
       JOIN sites si ON si.id = s.site_id JOIN users u ON u.id = s.submitter_id
      WHERE ${where.join(' AND ')} ORDER BY s.created_at DESC, s.id DESC LIMIT 500`,
    ...params,
  );
  return rows.map(adminSummary);
}

export function adminDetail(user, id) {
  const row = getSubmissionRow(id);
  assertSiteAccess(user, row.site_id);
  const b = loadBundle(row);
  const eff = effectiveOf(b);
  const attempts = q.all('SELECT * FROM ai_results WHERE submission_id = ? ORDER BY attempt DESC', id).map((r) => aiView(r, { admin: true }));
  const reviews = q.all('SELECT r.*, u.name AS reviewer_name FROM reviews r JOIN users u ON u.id = r.reviewer_id WHERE r.submission_id = ? ORDER BY r.id DESC', id).map(reviewView);
  const scoreForDue = eff?.score ?? b.ai?.risk_score ?? null;
  return {
    ...baseView(b),
    note: row.note || '',
    submitterName: row.submitter_name,
    photos: photosOf(id),
    afterPhotos: listFiles('action', id, 'after').map(fileView),
    ai: aiView(b.ai, { admin: true }),
    attempts,
    lastAttemptStatus: b.last?.status ?? null,
    review: reviewView(b.review),
    reviews,
    effective: effView(eff),
    stop: stopView(b.stop, { admin: true }),
    stopEligibility: stopEligibility(b),
    action: actionView(b.action),
    suggestedDueDate: scoreForDue ? suggestDueDate(scoreForDue) : null,
    policyVersion: POLICY_VERSION,
    history: listHistory('submission', id),
  };
}
