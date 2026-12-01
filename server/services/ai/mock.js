// 테스트용 AI. 키 없이 전체 흐름(분석 → 검토 → 조치)을 확인할 때 쓰며, 결과에는 항상 '테스트 응답'으로 표시된다.
// 실제 사진을 보지 않고 사진 바이트의 해시로 값을 정하므로 같은 사진은 항상 같은 결과가 나온다.
import crypto from 'node:crypto';
import { config } from '../../config/index.js';
import { AiError } from './gemini.js';

const types = Object.keys(config.training.types);

const hashOf = (images) => {
  const h = crypto.createHash('sha256');
  for (const im of images) h.update(im.data);
  return h.digest();
};

const sev = (element = '') => (/거더|교각|교대|1차/.test(element) ? 4 : /슬래브|배수|2차|노면/.test(element) ? 3 : 2);

export async function generateJson({ kind, context, images }) {
  const note = `${context?.note || ''} ${context?.locationDesc || ''}`;
  // 실패·증거 부족·형식 오류 경로를 시험하기 위한 표식. 실제 Gemini 호출에는 영향을 주지 않는다.
  if (note.includes('[AI-FAIL]')) throw new AiError('mock_failure', '테스트용 AI 실패입니다.', { retryable: false });
  if (note.includes('[AI-INVALID]')) return { output: { sufficient_evidence: true, defect_type: 'crack', level: 9 }, raw: '{"invalid":true}', model: 'mock-1' };

  if (kind === 'hazard') {
    const out = {
      sufficient_evidence: true,
      summary: `테스트 응답: "${String(context?.title || '').slice(0, 60)}" 문서의 지시 내용과 첨부 사진 ${images.length}장을 기준으로 한 예시 요약입니다.`,
      hazard_categories: ['추락', '낙하물'],
      concerns: ['작업 구역 통제 상태를 현장에서 다시 확인하세요.'],
      suggested_measures: ['작업 전 안전 점검 실시', '작업 구역 접근 통제'],
      uncertainty: '테스트 응답이므로 실제 사진을 분석하지 않았습니다.',
    };
    return { output: out, raw: JSON.stringify(out), model: 'mock-1' };
  }

  if (note.includes('[AI-INSUFFICIENT]')) {
    const out = { sufficient_evidence: false, rationale: '테스트 응답: 결함 부위를 확인하기 어렵습니다.', uncertainty: '초점과 조명이 부족한 것으로 가정했습니다.', evidence_gaps: ['결함 부위 근접 사진', '크기를 가늠할 수 있는 스케일 사진'] };
    return { output: out, raw: JSON.stringify(out), model: 'mock-1' };
  }

  const h = hashOf(images);
  const level = (h[0] % 5) + 1;
  const type = types[h[1] % types.length];
  const likelihood = Math.min(5, Math.max(1, level + (h[2] % 2)));
  const severity = Math.min(5, Math.max(1, sev(context?.element) + (h[3] % 2) - (level >= 4 ? 0 : 1)));
  const out = {
    sufficient_evidence: true,
    defect_type: type,
    level,
    likelihood,
    severity,
    rationale: `테스트 응답: 사진 해시로 정한 예시 결과입니다. 실제 사진 분석이 아닙니다. (${config.training.types[type]} ${level}단계)`,
    uncertainty: `인접 단계(${Math.max(1, level - 1)}~${Math.min(5, level + 1)}단계)와 구분이 어려울 수 있습니다.`,
    evidence_gaps: [],
  };
  return { output: out, raw: JSON.stringify(out), model: 'mock-1' };
}
