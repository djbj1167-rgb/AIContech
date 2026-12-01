import { config } from '../config/index.js';
import { addDays, dateKey } from '../lib/time.js';

const { risk } = config.policy;
const bands = [...risk.bands].sort((a, b) => b.min - a.min);

export const POLICY_VERSION = config.policy.version;
export const SCALE_MAX = risk.scaleMax;
export const STOP_WORK_MIN = risk.stopWorkMinScore;

export const isScale = (n) => Number.isInteger(n) && n >= 1 && n <= SCALE_MAX;
/** 위험성 점수 = 가능성 × 중대성. 재점검 우선순위 점수와는 별개다. */
export const scoreOf = (likelihood, severity) => likelihood * severity;
export const isValidScore = (s) => Number.isInteger(s) && s >= 1 && s <= SCALE_MAX * SCALE_MAX;

export function bandOf(score) {
  if (!isValidScore(score)) return null;
  return bands.find((b) => score >= b.min) || null;
}

export const gradeLabel = (score) => bandOf(score)?.label ?? null;

/** 확정된 위험성 점수에 따른 조치 기한 제안(YYYY-MM-DD). 값은 승인 전 예시다. */
export function suggestDueDate(score, fromMs = Date.now()) {
  const b = bandOf(score);
  return b ? dateKey(addDays(fromMs, b.dueDays)) : null;
}

/** 작업 중지는 유효한 AI 위험성 점수가 기준 이상일 때만 가능하다. */
export const canStopWork = (aiScore) => isValidScore(aiScore) && aiScore >= STOP_WORK_MIN;

export const publicPolicy = () => ({
  version: config.policy.version,
  status: config.policy.status,
  statusNote: config.policy.statusNote,
  scaleMax: SCALE_MAX,
  stopWorkMinScore: STOP_WORK_MIN,
  bands: risk.bands,
  quiz: config.policy.quiz,
  hazardOutcomes: config.policy.hazardReview.outcomes,
});
