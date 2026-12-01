// AI 응답 스키마와 서버 측 검증. AI가 돌려준 값은 이 검증을 통과해야만 저장·점수 계산에 쓰인다.
import { config } from '../../config/index.js';
import { SCALE_MAX } from '../risk.js';

export const DEFECT_TYPES = Object.keys(config.training.types);

/** Gemini responseSchema(OpenAPI 부분집합). 서버 검증이 최종 기준이므로 여기는 모델 유도용이다. */
export const defectResponseSchema = {
  type: 'OBJECT',
  properties: {
    sufficient_evidence: { type: 'BOOLEAN', description: '사진만으로 결함 종류와 단계를 판단할 수 있으면 true' },
    defect_type: { type: 'STRING', enum: DEFECT_TYPES },
    level: { type: 'INTEGER', description: '결함 단계 1~5' },
    likelihood: { type: 'INTEGER', description: '악화·사고 가능성 1~5' },
    severity: { type: 'INTEGER', description: '사고 시 중대성 1~5' },
    rationale: { type: 'STRING', description: '판단 근거. 사진에서 보이는 증거 중심, 한국어' },
    uncertainty: { type: 'STRING', description: '불확실한 부분과 단계가 갈릴 수 있는 경계, 한국어' },
    evidence_gaps: { type: 'ARRAY', items: { type: 'STRING' }, description: '증거가 부족할 때 추가로 필요한 정보' },
  },
  required: ['sufficient_evidence', 'rationale', 'uncertainty'],
};

export const hazardResponseSchema = {
  type: 'OBJECT',
  properties: {
    sufficient_evidence: { type: 'BOOLEAN' },
    summary: { type: 'STRING', description: '지시 내용과 사진에서 확인되는 위험 요인 요약' },
    hazard_categories: { type: 'ARRAY', items: { type: 'STRING' } },
    concerns: { type: 'ARRAY', items: { type: 'STRING' }, description: '추가로 확인해야 할 사항' },
    suggested_measures: { type: 'ARRAY', items: { type: 'STRING' } },
    uncertainty: { type: 'STRING' },
  },
  required: ['sufficient_evidence', 'summary', 'uncertainty'],
};

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isInt = (n) => Number.isInteger(n);

/**
 * @returns {{ ok: true, value: object } | { ok: false, reason: string }}
 */
export function validateDefectAnalysis(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'JSON 객체가 아닙니다.' };
  if (typeof raw.sufficient_evidence !== 'boolean') return { ok: false, reason: 'sufficient_evidence가 불리언이 아닙니다.' };

  const rationale = text(raw.rationale, 2000);
  const uncertainty = text(raw.uncertainty, 1000);
  const gaps = Array.isArray(raw.evidence_gaps)
    ? raw.evidence_gaps.filter((g) => typeof g === 'string' && g.trim()).map((g) => g.trim().slice(0, 200)).slice(0, 10)
    : [];

  if (!raw.sufficient_evidence) {
    return { ok: true, value: { sufficient: false, rationale, uncertainty, evidenceGaps: gaps } };
  }
  if (!DEFECT_TYPES.includes(raw.defect_type)) return { ok: false, reason: `defect_type 값이 올바르지 않습니다: ${String(raw.defect_type).slice(0, 30)}` };
  for (const k of ['level', 'likelihood', 'severity']) {
    if (!isInt(raw[k]) || raw[k] < 1 || raw[k] > SCALE_MAX) return { ok: false, reason: `${k}는 1~${SCALE_MAX} 정수여야 합니다.` };
  }
  if (!rationale) return { ok: false, reason: 'rationale이 비어 있습니다.' };
  return {
    ok: true,
    value: {
      sufficient: true,
      defectType: raw.defect_type,
      level: raw.level,
      likelihood: raw.likelihood,
      severity: raw.severity,
      rationale,
      uncertainty,
      evidenceGaps: gaps,
    },
  };
}

const list = (v, n, len) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, len)).slice(0, n) : []);

export function validateHazardAnalysis(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'JSON 객체가 아닙니다.' };
  if (typeof raw.sufficient_evidence !== 'boolean') return { ok: false, reason: 'sufficient_evidence가 불리언이 아닙니다.' };
  const summary = text(raw.summary, 2000);
  if (!summary) return { ok: false, reason: 'summary가 비어 있습니다.' };
  return {
    ok: true,
    value: {
      sufficient: raw.sufficient_evidence,
      summary,
      hazardCategories: list(raw.hazard_categories, 10, 80),
      concerns: list(raw.concerns, 10, 300),
      suggestedMeasures: list(raw.suggested_measures, 10, 300),
      uncertainty: text(raw.uncertainty, 1000),
    },
  };
}
