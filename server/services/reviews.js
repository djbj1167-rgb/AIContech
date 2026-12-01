// 관리자 검토(AI 판정 확인·수정)와 작업 중지. 서버가 모든 조건을 다시 확인한다.
import { config } from '../config/index.js';
import { q, tx } from '../db/index.js';
import { badRequest } from '../lib/errors.js';
import { int, oneOf, str } from '../lib/validate.js';
import { assertSiteAccess } from '../middleware/auth.js';
import { requestReanalysis } from './ai/index.js';
import { logEvent } from './history.js';
import { POLICY_VERSION, SCALE_MAX, scoreOf, suggestDueDate } from './risk.js';
import { adminDetail, getSubmissionRow, loadBundle, stopEligibility } from './submissions.js';

const TYPES = Object.keys(config.training.types);

/** AI 판정을 확인하거나 수정한다. AI 원본은 그대로 두고 최종 값과 사유를 별도 행으로 쌓는다. */
export function saveReview(user, submissionId, body) {
  const row = getSubmissionRow(submissionId);
  assertSiteAccess(user, row.site_id);

  const b = loadBundle(row);
  const type = oneOf(body.type, '결함 종류', TYPES);
  const level = int(body.level, '결함 단계', { min: 1, max: 5 });
  // AI 값이 있으면 가능성·중대성은 생략할 수 있다. 없으면 관리자가 직접 입력해야 한다.
  const likelihood = int(body.likelihood ?? b.ai?.likelihood, '가능성', { min: 1, max: SCALE_MAX });
  const severity = int(body.severity ?? b.ai?.severity, '중대성', { min: 1, max: SCALE_MAX });
  const reason = str(body.reason, '사유', { max: 1000 });

  const corrected = !b.ai
    || b.ai.defect_type !== type || b.ai.level !== level || b.ai.likelihood !== likelihood || b.ai.severity !== severity;
  if (corrected && !reason) {
    throw badRequest(b.ai ? 'AI 판정과 다르게 확정하려면 수정 사유를 입력하세요.' : 'AI 결과가 없는 접수는 판정 근거를 입력하세요.', 'reason_required');
  }

  const score = scoreOf(likelihood, severity);
  tx(() => {
    const now = Date.now();
    const first = !q.get('SELECT 1 AS x FROM reviews WHERE submission_id = ?', submissionId);
    q.run(
      `INSERT INTO reviews(submission_id, ai_result_id, reviewer_id, final_type, final_level, final_likelihood, final_severity, final_score, corrected, reason, policy_version, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      submissionId, b.ai?.id ?? null, user.id, type, level, likelihood, severity, score, corrected ? 1 : 0, reason || null, POLICY_VERSION, now,
    );
    logEvent({
      entity: 'submission', entityId: submissionId, siteId: row.site_id, event: 'reviewed', actorId: user.id,
      detail: { type, level, likelihood, severity, score, corrected, aiScore: b.ai?.risk_score ?? null },
    });
    // 처음 확정한 위험성 점수로 조치 기한을 제안한다. 이후 기한은 관리자가 직접 수정한다.
    if (first && !b.action?.due_date) {
      const due = suggestDueDate(score, now);
      q.run('UPDATE actions SET due_date = ?, updated_at = ? WHERE submission_id = ?', due, now, submissionId);
      logEvent({ entity: 'submission', entityId: submissionId, siteId: row.site_id, event: 'due_suggested', actorId: user.id, detail: { dueDate: due, score, policyVersion: POLICY_VERSION } });
    }
    q.run('UPDATE submissions SET updated_at = ? WHERE id = ?', now, submissionId);
  });
  return adminDetail(user, submissionId);
}

/**
 * 작업 중지 확정. 최신 유효 AI 점수가 기준 이상이어야 하며, 접수당 1건만 기록한다.
 * 이미 중지된 접수에 다시 요청하면 새 기록 없이 기존 기록을 돌려준다.
 */
export function confirmStopWork(user, submissionId, body) {
  const row = getSubmissionRow(submissionId);
  assertSiteAccess(user, row.site_id);
  if (body.confirm !== true) throw badRequest('작업 중지를 확정하려면 확인이 필요합니다.', 'confirm_required');
  const reason = str(body.reason, '작업 중지 사유', { required: true, max: 500 });

  const result = tx(() => {
    const b = loadBundle(row);
    if (b.stop) return { duplicate: true };
    const el = stopEligibility(b);
    if (!el.allowed) throw badRequest(el.message, `stop_${el.reason}`);
    q.run(
      'INSERT INTO work_stops(submission_id, status, reason, actor_id, ai_result_id, score, created_at) VALUES (?,?,?,?,?,?,?)',
      submissionId, 'stopped', reason, user.id, b.ai.id, b.ai.risk_score, Date.now(),
    );
    logEvent({ entity: 'submission', entityId: submissionId, siteId: row.site_id, event: 'work_stopped', actorId: user.id, detail: { reason, score: b.ai.risk_score, aiResultId: b.ai.id } });
    return { duplicate: false };
  });
  return { ...result, submission: adminDetail(user, submissionId) };
}

export function reanalyze(user, submissionId) {
  const row = getSubmissionRow(submissionId);
  assertSiteAccess(user, row.site_id);
  const r = requestReanalysis(submissionId, user.id);
  if (r.queued) {
    logEvent({ entity: 'submission', entityId: submissionId, siteId: row.site_id, event: 'reanalysis_requested', actorId: user.id });
  }
  return { ...r, submission: adminDetail(user, submissionId) };
}
