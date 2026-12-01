// 추가 위험 요인: AI 분석 요청과 관리자 검토. AI 원본 출력은 수정하지 않고 검토 결과를 별도 행으로 쌓는다.
import { config } from '../../config/index.js';
import { q, json } from '../../db/index.js';
import { badRequest, conflict } from '../../lib/errors.js';
import { int, oneOf, str } from '../../lib/validate.js';
import { assertSiteAccess } from '../../middleware/auth.js';
import { analyzeHazard } from '../ai/index.js';
import { logEvent } from '../history.js';
import { listFiles, readBlob } from '../storage.js';
import { getRecordRow, recordDetail } from './index.js';

const OUTCOMES = config.policy.hazardReview.outcomes.map((o) => o.key);
const MAX_AI_PHOTOS = 6;

function hazardRecord(user, id) {
  const r = getRecordRow(id);
  assertSiteAccess(user, r.site_id);
  if (r.type !== 'additional_hazard') throw badRequest('추가 위험 요인 문서만 AI 검토를 지원합니다.', 'validation');
  return r;
}

/** 지시 내용과 지시 사진을 AI에 보내 결과를 저장한다. 호출 한 번이 결과 한 건이다. */
export async function requestHazardAi(user, id) {
  const r = hazardRecord(user, id);
  const data = json.parse(r.data, {});
  const instruction = data.instruction?.content || '';
  const images = listFiles('record', id, 'instruction')
    .filter((f) => f.mime.startsWith('image/'))
    .slice(0, MAX_AI_PHOTOS)
    .map((f) => ({ mime: f.mime, data: readBlob(f.storage_key) }));
  if (!instruction && !images.length) {
    throw badRequest('AI가 분석할 지시 내용이나 지시 사진이 없습니다.', 'no_evidence');
  }
  const resultId = await analyzeHazard({ record: r, instruction, images, requestedBy: user.id });
  logEvent({ entity: 'record', entityId: id, siteId: r.site_id, event: 'hazard_ai_requested', actorId: user.id, detail: { resultId } });
  return recordDetail(user, id);
}

/** AI 결과에 대한 검토 결과를 사유와 함께 저장한다. AI 결과 없이는 검토할 수 없다. */
export function saveHazardReview(user, id, body) {
  const r = hazardRecord(user, id);
  const aiResultId = int(body.aiResultId, 'AI 결과', { min: 1 });
  const ai = q.get('SELECT id, record_id FROM hazard_ai_results WHERE id = ?', aiResultId);
  if (!ai || ai.record_id !== id) throw conflict('이 문서의 AI 결과가 아닙니다.', 'invalid_ai_result');
  const outcome = oneOf(body.outcome, '검토 결과', OUTCOMES);
  const rationale = str(body.rationale, '검토 사유', { required: true, max: 1500 });
  q.run(
    'INSERT INTO hazard_reviews(record_id, ai_result_id, reviewer_id, outcome, rationale, created_at) VALUES (?,?,?,?,?,?)',
    id, aiResultId, user.id, outcome, rationale, Date.now(),
  );
  logEvent({ entity: 'record', entityId: id, siteId: r.site_id, event: 'hazard_reviewed', actorId: user.id, detail: { aiResultId, outcome } });
  return recordDetail(user, id);
}
