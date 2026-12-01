// 위험성 평가표(구 발주처 결함표). 화면과 CSV가 같은 행 데이터를 쓴다.
import { config } from '../config/index.js';
import { q } from '../db/index.js';
import { MODELS } from '../config/models.js';
import { toCsv } from '../lib/csv.js';
import { dateTimeKey } from '../lib/time.js';
import { ANALYSIS_LABELS, actionView, effectiveOf, loadBundle } from './submissions.js';
import { bandOf } from './risk.js';

const PENDING = '확정 대기';
const TYPES = config.training.types;
const ACTION_LABELS = { received: '접수', in_progress: '조치중', completed: '조치 완료' };

export const REGISTER_TITLE = '위험성 평가표';

export const COLUMNS = [
  { key: 'id', label: '접수번호' },
  { key: 'site', label: '현장' },
  { key: 'structure', label: '구분' },
  { key: 'element', label: '부재' },
  { key: 'location', label: '위치 설명' },
  { key: 'aiClass', label: 'AI 분류' },
  { key: 'finalClass', label: '최종 판정' },
  { key: 'aiRisk', label: 'AI 위험성' },
  { key: 'finalRisk', label: '최종 위험성' },
  { key: 'actionStatus', label: '조치 상태' },
  { key: 'dueDate', label: '조치 기한' },
  { key: 'assignee', label: '담당자' },
  { key: 'stop', label: '작업 중지' },
  { key: 'rationale', label: '근거' },
  { key: 'createdAt', label: '접수일시' },
];

const cls = (type, level) => `${TYPES[type] ?? type} ${level}단계`;
const risk = (l, s, score) => {
  const b = bandOf(score);
  return `${l}×${s}=${score}점${b ? ` (${b.label})` : ''}`;
};

function rowOf(b) {
  const s = b.sub;
  const eff = effectiveOf(b);
  const act = actionView(b.action);
  const aiText = b.ai
    ? `${cls(b.ai.defect_type, b.ai.level)}${b.ai.is_test ? ' [테스트 응답]' : ''}`
    : ANALYSIS_LABELS[s.analysis_status];
  const actionText = act ? `${ACTION_LABELS[act.status]}${act.overdue ? ' · 기한 초과' : ''}` : '';
  let rationale = PENDING;
  if (b.review) rationale = b.review.reason || '(AI 판정 확인)';
  else if (b.ai) rationale = `${b.ai.rationale} (AI, ${PENDING})`;
  return {
    id: s.id,
    siteId: s.site_id,
    level: eff?.level ?? null,
    gradeColor: bandOf(eff?.score)?.color ?? null,
    pending: !b.review,
    cells: {
      id: s.id,
      site: s.site_name,
      structure: MODELS[s.model_type]?.label ?? s.model_type,
      element: s.element,
      location: s.location_desc || '',
      aiClass: aiText,
      finalClass: b.review ? cls(b.review.final_type, b.review.final_level) : PENDING,
      aiRisk: b.ai ? risk(b.ai.likelihood, b.ai.severity, b.ai.risk_score) : ANALYSIS_LABELS[s.analysis_status],
      finalRisk: b.review ? risk(b.review.final_likelihood, b.review.final_severity, b.review.final_score) : PENDING,
      actionStatus: actionText,
      dueDate: act?.dueDate || '',
      assignee: act?.assignee || '',
      stop: b.stop ? `중지됨: ${b.stop.reason}` : '',
      rationale,
      createdAt: dateTimeKey(s.created_at),
    },
  };
}

export function buildRegister(siteIds) {
  if (!siteIds.length) return { title: REGISTER_TITLE, columns: COLUMNS, rows: [], counts: { total: 0, pending: 0 } };
  const rows = q.all(
    `SELECT s.*, si.name AS site_name, u.name AS submitter_name FROM submissions s
       JOIN sites si ON si.id = s.site_id JOIN users u ON u.id = s.submitter_id
      WHERE s.site_id IN (${siteIds.map(() => '?').join(',')})`,
    ...siteIds,
  ).map((r) => rowOf(loadBundle(r)));
  // 단계가 높은 순, 같으면 접수 번호 순. 확정 전 항목도 AI 값이 있으면 같이 정렬된다.
  rows.sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.id.localeCompare(b.id));
  return {
    title: REGISTER_TITLE,
    policyStatus: config.policy.status,
    columns: COLUMNS,
    rows,
    counts: { total: rows.length, pending: rows.filter((r) => r.pending).length },
  };
}

export function registerCsv(siteIds) {
  const reg = buildRegister(siteIds);
  return toCsv(reg.columns.map((c) => c.label), reg.rows.map((r) => reg.columns.map((c) => r.cells[c.key])));
}
