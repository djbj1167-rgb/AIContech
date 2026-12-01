// AI 분석 오케스트레이션: 제공자 선택, 큐, 재시도, 응답 검증, 결과 저장.
import { config } from '../../config/index.js';
import { q, tx } from '../../db/index.js';
import { conflict, notFound } from '../../lib/errors.js';
import { logEvent } from '../history.js';
import { POLICY_VERSION, scoreOf } from '../risk.js';
import { readBlob } from '../storage.js';
import { AiError, generateJson as geminiGenerate } from './gemini.js';
import { generateJson as mockGenerate } from './mock.js';
import { defectSystemPrompt, defectUserPrompt, hazardSystemPrompt, hazardUserPrompt } from './prompt.js';
import { defectResponseSchema, hazardResponseSchema, validateDefectAnalysis, validateHazardAnalysis } from './schema.js';

const isMock = config.ai.provider === 'mock';
export const providerInfo = {
  name: config.ai.provider,
  model: isMock ? 'mock-1' : config.ai.gemini.model,
  isTest: isMock,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(args) {
  return isMock ? mockGenerate(args) : geminiGenerate(args);
}

/** 일시적 오류(429/5xx/시간 초과 등)만 짧게 재시도한다. */
async function callWithRetry(args) {
  let lastErr;
  for (let i = 0; i <= config.ai.maxAutoRetries; i++) {
    try {
      return await call(args);
    } catch (e) {
      lastErr = e;
      if (!(e instanceof AiError) || !e.retryable || i === config.ai.maxAutoRetries) break;
      await sleep(1500 * (i + 1));
    }
  }
  throw lastErr;
}

const errInfo = (e) => (e instanceof AiError
  ? { code: e.code, message: e.message }
  : { code: 'internal', message: 'AI 분석 중 내부 오류가 발생했습니다.' });

/* ---------------- 결함 사진 분석 ---------------- */

function loadSubmissionInput(submissionId) {
  const s = q.get('SELECT * FROM submissions WHERE id = ?', submissionId);
  if (!s) return null;
  const files = q.all("SELECT * FROM files WHERE ref_type = 'submission' AND ref_id = ? ORDER BY created_at, id", submissionId);
  const images = files.map((f) => ({ mime: f.mime, data: readBlob(f.storage_key) }));
  return { s, images };
}

/** 한 번의 분석 시도를 실행하고 결과 행을 저장한다. */
async function runAnalysis(submissionId, requestedBy) {
  const input = loadSubmissionInput(submissionId);
  if (!input) return;
  const { s, images } = input;

  const { attempt, resultId } = tx(() => {
    const last = q.get('SELECT MAX(attempt) AS n FROM ai_results WHERE submission_id = ?', submissionId);
    const n = (last?.n || 0) + 1;
    const r = q.run(
      `INSERT INTO ai_results(submission_id, attempt, status, provider, model, is_test, prompt_version, policy_version, requested_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      submissionId, n, 'running', providerInfo.name, providerInfo.model, providerInfo.isTest ? 1 : 0, config.ai.promptVersion, POLICY_VERSION, requestedBy ?? null, Date.now(),
    );
    q.run("UPDATE submissions SET analysis_status = 'running', updated_at = ? WHERE id = ?", Date.now(), submissionId);
    logEvent({ entity: 'submission', entityId: submissionId, siteId: s.site_id, event: 'analysis_started', actorId: requestedBy, detail: { attempt: n } });
    return { attempt: n, resultId: Number(r.lastInsertRowid) };
  });

  const finish = (status, fields) => tx(() => {
    q.run(
      `UPDATE ai_results SET status = ?, defect_type = ?, level = ?, likelihood = ?, severity = ?, risk_score = ?,
              rationale = ?, uncertainty = ?, evidence_gaps = ?, raw_output = ?, error_code = ?, error_message = ?, finished_at = ?
        WHERE id = ?`,
      status, fields.defectType ?? null, fields.level ?? null, fields.likelihood ?? null, fields.severity ?? null, fields.score ?? null,
      fields.rationale ?? null, fields.uncertainty ?? null, fields.gaps ? JSON.stringify(fields.gaps) : null, fields.raw ?? null,
      fields.errorCode ?? null, fields.errorMessage ?? null, Date.now(), resultId,
    );
    q.run('UPDATE submissions SET analysis_status = ?, updated_at = ? WHERE id = ?', status, Date.now(), submissionId);
    logEvent({
      entity: 'submission', entityId: submissionId, siteId: s.site_id,
      event: status === 'done' ? 'analysis_done' : status === 'insufficient' ? 'analysis_insufficient' : 'analysis_failed',
      detail: { attempt, score: fields.score ?? null, error: fields.errorCode ?? null },
    });
  });

  try {
    const { output, raw } = await callWithRetry({
      kind: 'defect',
      system: defectSystemPrompt,
      prompt: defectUserPrompt({ modelType: s.model_type, element: s.element, locationDesc: s.location_desc, note: s.note, photoCount: images.length }),
      schema: defectResponseSchema,
      images,
      context: { note: s.note, locationDesc: s.location_desc, element: s.element },
    });
    const v = validateDefectAnalysis(output);
    if (!v.ok) {
      finish('failed', { raw, errorCode: 'invalid_response', errorMessage: `AI 응답 형식 검증에 실패했습니다. ${v.reason}` });
      return;
    }
    const a = v.value;
    if (!a.sufficient) {
      finish('insufficient', { raw, rationale: a.rationale, uncertainty: a.uncertainty, gaps: a.evidenceGaps });
      return;
    }
    finish('done', {
      raw, defectType: a.defectType, level: a.level, likelihood: a.likelihood, severity: a.severity,
      score: scoreOf(a.likelihood, a.severity), rationale: a.rationale, uncertainty: a.uncertainty, gaps: a.evidenceGaps,
    });
  } catch (e) {
    const info = errInfo(e);
    if (!(e instanceof AiError)) console.error('[ai] 분석 오류', e);
    finish('failed', { errorCode: info.code, errorMessage: info.message });
  }
}

/* ---------------- 작업 큐 ---------------- */

const waiting = [];
const queued = new Set();
let active = 0;

function pump() {
  while (active < config.ai.concurrency && waiting.length) {
    const job = waiting.shift();
    active++;
    runAnalysis(job.id, job.requestedBy)
      .catch((e) => console.error('[ai] 큐 작업 오류', e))
      .finally(() => { active--; queued.delete(job.id); pump(); });
  }
}

/** 분석을 큐에 넣는다. 같은 접수가 이미 대기·실행 중이면 새로 만들지 않는다. */
export function enqueueAnalysis(submissionId, requestedBy = null) {
  if (queued.has(submissionId)) return false;
  queued.add(submissionId);
  waiting.push({ id: submissionId, requestedBy });
  setImmediate(pump);
  return true;
}

/** 관리자의 재분석 요청. 진행 중인 분석이 있으면 거절하고, 샘플 데이터는 분석하지 않는다. */
export function requestReanalysis(submissionId, actorId) {
  const s = q.get('SELECT id, analysis_status, is_sample FROM submissions WHERE id = ?', submissionId);
  if (!s) throw notFound('접수를 찾을 수 없습니다.');
  if (s.is_sample) throw conflict('샘플 데이터는 재분석할 수 없습니다.', 'sample_readonly');
  if (queued.has(submissionId) || s.analysis_status === 'running' || s.analysis_status === 'pending') {
    return { queued: false, alreadyRunning: true };
  }
  q.run("UPDATE submissions SET analysis_status = 'pending', updated_at = ? WHERE id = ?", Date.now(), submissionId);
  enqueueAnalysis(submissionId, actorId);
  return { queued: true, alreadyRunning: false };
}

/** 서버가 재시작되면 중단된 분석을 이어서 처리한다. */
export function resumePendingAnalyses() {
  q.run("UPDATE ai_results SET status = 'failed', error_code = 'interrupted', error_message = '서버가 재시작되어 분석이 중단되었습니다.', finished_at = ? WHERE status = 'running'", Date.now());
  const rows = q.all("SELECT id FROM submissions WHERE analysis_status IN ('pending','running') AND is_sample = 0 ORDER BY created_at");
  for (const r of rows) {
    q.run("UPDATE submissions SET analysis_status = 'pending' WHERE id = ?", r.id);
    enqueueAnalysis(r.id);
  }
  return rows.length;
}

export const queueStats = () => ({ waiting: waiting.length, active });

/* ---------------- 추가 위험 요인 AI 검토 ---------------- */

/** 문서의 지시 내용과 사진을 분석해 결과를 저장한다. 요청 한 건당 한 행이 남는다. */
export async function analyzeHazard({ record, instruction, images, requestedBy }) {
  let status = 'done';
  let original = null;
  let errorMessage = null;
  let model = providerInfo.model;
  try {
    const res = await callWithRetry({
      kind: 'hazard',
      system: hazardSystemPrompt,
      prompt: hazardUserPrompt({ title: record.title, company: record.company, instruction, photoCount: images.length }),
      schema: hazardResponseSchema,
      images,
      context: { title: record.title },
    });
    model = res.model || model;
    const v = validateHazardAnalysis(res.output);
    if (!v.ok) {
      status = 'failed';
      errorMessage = `AI 응답 형식 검증에 실패했습니다. ${v.reason}`;
      original = res.raw;
    } else {
      original = res.raw;
      if (!v.value.sufficient) status = 'insufficient';
    }
  } catch (e) {
    status = 'failed';
    errorMessage = errInfo(e).message;
    if (!(e instanceof AiError)) console.error('[ai] 위험 요인 분석 오류', e);
  }
  const r = q.run(
    `INSERT INTO hazard_ai_results(record_id, status, provider, model, is_test, original_output, error_message, requested_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    record.id, status, providerInfo.name, model, providerInfo.isTest ? 1 : 0, original, errorMessage, requestedBy, Date.now(),
  );
  return Number(r.lastInsertRowid);
}
