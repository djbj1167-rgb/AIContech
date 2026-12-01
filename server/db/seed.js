// 개발·시연용 예시 데이터: 현장, 계정, 기준 HTML의 샘플 결함 26건, 안전 자료 샘플.
// 샘플 결함은 is_sample=1과 '샘플' AI 결과(is_test=1)로 표시되며, 실제 사진은 없다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODELS } from '../config/models.js';
import { q, tx, nextId } from './index.js';
import { hashPassword } from '../lib/password.js';
import { addDays, dateKey, DAY } from '../lib/time.js';
import { POLICY_VERSION, bandOf, scoreOf } from '../services/risk.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const defects = JSON.parse(fs.readFileSync(path.join(here, 'seed', 'sample-defects.json'), 'utf8'));

const SITES = [
  { id: 'site-a', name: '가양대교 보수공사', model: 'bridge' },
  { id: 'site-b', name: '북악터널 정밀점검', model: 'tunnel' },
  { id: 'site-c', name: '남산대교 정기점검', model: 'bridge' },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 기준 HTML의 위험성 예시 계산(riskCalc)을 그대로 옮겼다. */
function sampleRisk(d) {
  const imp = d.S ?? (/거더|교각|교대|1차|기둥/.test(d.member) ? 3 : /슬래브|배수|2차/.test(d.member) ? 2 : 1);
  const env = d.E ?? (/누수|백태|습윤/.test(d.spec) ? 3 : 2);
  const pub = /난간|슬래브|천단/.test(d.member + d.name) ? 2 : 1;
  const likelihood = clamp(d.level + (env === 3 ? 1 : 0), 1, 5);
  const severity = clamp(imp + pub, 1, 5);
  return { likelihood, severity, score: scoreOf(likelihood, severity) };
}

// [결함 ID, 접수 경과일(음수), 조치 상태, 완료 경과일]
const ACTION_SEED = [
  ['B-13', -3, 'in_progress'], ['B-02', -9, 'received'], ['B-09', -5, 'in_progress'], ['T-04', -2, 'received'],
  ['B-01', -1, 'received'], ['B-08', -4, 'in_progress'], ['B-03', -2, 'received'], ['T-03', 0, 'received'],
  ['T-05', -12, 'received'], ['B-10', -20, 'completed', -6], ['B-06', -35, 'completed', -30],
];
const ASSIGNEES = ['김현장', '박안전', '이점검', '최보수'];

export function seedDatabase({ adminPassword, fieldPassword }) {
  if (q.get('SELECT COUNT(*) AS n FROM users').n > 0) return { skipped: true };
  const now = Date.now();

  tx(() => {
    for (const s of SITES) q.run('INSERT INTO sites(id, name, model_type, model_version) VALUES (?,?,?,?)', s.id, s.name, s.model, MODELS[s.model].version);

    const users = [
      { id: 'u-admin', login: 'admin', name: '관리자', role: 'admin', company: '시설안전팀', pw: adminPassword, sites: ['site-a', 'site-b', 'site-c'] },
      { id: 'u-admin-a', login: 'admin-a', name: '가양 현장 관리자', role: 'admin', company: '시설안전팀', pw: adminPassword, sites: ['site-a'] },
      { id: 'u-worker1', login: 'worker1', name: '김현장', role: 'field', company: '한솔건설', pw: fieldPassword, sites: ['site-a'] },
      { id: 'u-worker2', login: 'worker2', name: '박안전', role: 'field', company: '대한토건', pw: fieldPassword, sites: ['site-b'] },
      { id: 'u-worker3', login: 'worker3', name: '이점검', role: 'field', company: '한솔건설', pw: fieldPassword, sites: ['site-a'] },
    ];
    for (const u of users) {
      q.run('INSERT INTO users(id, login_id, name, company, role, password_hash, created_at) VALUES (?,?,?,?,?,?,?)', u.id, u.login, u.name, u.company, u.role, hashPassword(u.pw), now);
      for (const s of u.sites) q.run('INSERT INTO user_sites(user_id, site_id) VALUES (?,?)', u.id, s);
    }

    seedDefects(now);
    seedRecords(now);
  });
  return { skipped: false };
}

function seedDefects(now) {
  const siteOf = { bridge: 'site-a', tunnel: 'site-b' };
  const submitterOf = { bridge: 'u-worker1', tunnel: 'u-worker2' };
  const actionPlan = new Map(ACTION_SEED.map((a, i) => [a[0], { off: a[1], status: a[2], doneOff: a[3], assignee: ASSIGNEES[i % 4] }]));
  const hist = (...args) => q.run(...args);

  defects.forEach((d, idx) => {
    const siteId = siteOf[d.model];
    const risk = sampleRisk(d);
    const plan = actionPlan.get(d.id);
    const created = plan ? addDays(now, plan.off) : addDays(now, -(10 + (idx % 14)));
    const sampleRef = { type: d.type, level: d.level, seed: d.seed, name: d.name, spec: d.spec };

    q.run(
      `INSERT INTO submissions(id, site_id, submitter_id, client_request_id, model_type, model_version, element,
         pos_x, pos_y, pos_z, dir_x, dir_y, dir_z, location_desc, note, analysis_status, is_sample, sample_ref, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'done',1,?,?,?)`,
      d.id, siteId, submitterOf[d.model], `seed-${d.id}`, d.model, MODELS[d.model].version, d.member,
      ...d.pos, ...d.dir, d.name, d.spec, JSON.stringify(sampleRef), created, created,
    );
    const output = { sufficient_evidence: true, defect_type: d.type, level: d.level, likelihood: risk.likelihood, severity: risk.severity, rationale: `샘플 데이터(기준 HTML 예시): ${d.spec}`, uncertainty: '예시 데이터이며 실제 AI 분석 결과가 아닙니다.' };
    const ai = q.run(
      `INSERT INTO ai_results(submission_id, attempt, status, provider, model, is_test, prompt_version, policy_version, defect_type, level, likelihood, severity, risk_score,
         rationale, uncertainty, evidence_gaps, raw_output, created_at, finished_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      d.id, 1, 'done', 'sample', 'baseline-example', 1, 'sample', POLICY_VERSION, d.type, d.level, risk.likelihood, risk.severity, risk.score,
      output.rationale, output.uncertainty, '[]', JSON.stringify(output), created, created,
    );
    const aiId = Number(ai.lastInsertRowid);

    const due = plan ? dateKey(addDays(created, bandOf(risk.score).dueDays)) : null;
    const done = plan?.status === 'completed';
    q.run(
      `INSERT INTO actions(submission_id, status, assignee, due_date, completion_note, started_at, completed_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      d.id, plan?.status ?? 'received', plan?.assignee ?? null, due, done ? '보수 완료 (샘플)' : null,
      plan && plan.status !== 'received' ? created + DAY * 0.3 : null, done ? addDays(now, plan.doneOff) : null, created, now,
    );

    const event = (event, actor, detail, at) => hist(
      "INSERT INTO history(entity, entity_id, site_id, event, actor_id, detail, at) VALUES ('submission',?,?,?,?,?,?)",
      d.id, siteId, event, actor, JSON.stringify({ sample: true, ...detail }), at,
    );
    event('submitted', submitterOf[d.model], {}, created);
    event('analysis_done', null, { score: risk.score }, created);

    if (done) {
      q.run(
        `INSERT INTO reviews(submission_id, ai_result_id, reviewer_id, final_type, final_level, final_likelihood, final_severity, final_score, corrected, reason, policy_version, created_at)
         VALUES (?,?,?,?,?,?,?,?,0,?,?,?)`,
        d.id, aiId, 'u-admin', d.type, d.level, risk.likelihood, risk.severity, risk.score, '샘플: AI 판정 확인', POLICY_VERSION, created + DAY * 0.2,
      );
      event('reviewed', 'u-admin', { type: d.type, level: d.level, score: risk.score, corrected: false }, created + DAY * 0.2);
      event('action_completed', 'u-admin', { photos: 0 }, addDays(now, plan.doneOff));
    }
    if (d.id === 'B-13') {
      q.run('INSERT INTO work_stops(submission_id, status, reason, actor_id, ai_result_id, score, created_at) VALUES (?,?,?,?,?,?,?)', d.id, 'stopped', '샘플: 철근 단면 감소로 하부 작업 중지', 'u-admin', aiId, risk.score, created + DAY * 0.1);
      event('work_stopped', 'u-admin', { reason: '샘플: 철근 단면 감소로 하부 작업 중지', score: risk.score }, created + DAY * 0.1);
    }
  });
}

function insertRecord({ id, siteId, type, docNo, title, company, category, workType, docDate, status, actionStatus, authorCategory, data }, now) {
  q.run(
    `INSERT INTO records(id, site_id, type, doc_no, title, company, category, work_type, doc_date, status, action_status, author_id, author_category, data, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, siteId, type, docNo, title, company ?? null, category ?? null, workType ?? null, docDate, status ?? null, actionStatus ?? null, 'u-admin', authorCategory ?? null, JSON.stringify(data), now, now,
  );
  q.run("INSERT INTO history(entity, entity_id, site_id, event, actor_id, detail, at) VALUES ('record',?,?,?,?,?,?)", id, siteId, 'record_created', 'u-admin', JSON.stringify({ sample: true }), now);
}

function insertItem(recordId, seq, v, now) {
  const score = v.frequency ? scoreOf(v.frequency, v.severity) : null;
  const rScore = v.residualFrequency ? scoreOf(v.residualFrequency, v.residualSeverity) : null;
  const id = nextId('ITM', 6);
  q.run(
    `INSERT INTO record_items(id, record_id, seq, work_type, location, subject, hazards, incident_type, frequency, severity, score, grade, priority,
       reduction_measures, residual_frequency, residual_severity, residual_score, residual_grade, headcount, assignee, verifier, work_from, work_to, policy_version, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, recordId, seq, v.workType, v.location, v.subject ?? null, v.hazards, v.incidentType, v.frequency ?? null, v.severity ?? null, score, bandOf(score)?.label ?? null, v.priority ? 1 : 0,
    v.reductionMeasures ?? null, v.residualFrequency ?? null, v.residualSeverity ?? null, rScore, bandOf(rScore)?.label ?? null, v.headcount ?? null, v.assignee ?? null, v.verifier ?? null,
    v.workFrom ?? null, v.workTo ?? null, POLICY_VERSION, now, now,
  );
  return id;
}

function seedRecords(now) {
  const today = dateKey(now);
  const ago = (n) => dateKey(addDays(now, -n));

  insertRecord({
    id: nextId('DOC', 5), siteId: 'site-a', type: 'near_miss', docNo: 'NM-0001', title: '거더 하부 점검 중 공구 낙하', company: '한솔건설', category: '낙하', workType: '점검 작업', docDate: ago(6),
    data: { incidentSite: 'P2 교각 인근 작업 발판', incidentType: '낙하', hazards: '작업 발판 위 공구를 고정하지 않아 하부로 낙하할 뻔함.', reductionMeasures: '공구 안전줄 사용, 하부 통제구역 설정' },
  }, now);

  insertRecord({
    id: nextId('DOC', 5), siteId: 'site-a', type: 'work_permit', docNo: 'WP-0001', title: '교각 캡 단면 보수 고소작업', company: '한솔건설', workType: '고소작업', docDate: ago(4), status: 'completed',
    data: {
      request: { workContent: 'P1 교각 캡 단면 보수를 위한 고소작업', workLocation: 'P1 교각 캡', workFrom: ago(3), workTo: ago(2), headcount: 4, hazards: '추락, 낙하물', safetyMeasures: '안전대 착용, 하부 통제', requestedBy: '김현장' },
      completion: { completedOn: ago(2), result: '계획대로 완료', notes: '특이사항 없음', confirmedBy: '박안전' },
    },
  }, now);

  const ia = nextId('DOC', 5);
  insertRecord({
    id: ia, siteId: 'site-a', type: 'initial_assessment', docNo: 'IA-0001', title: '가양대교 보수공사 최초 위험성 평가', company: '한솔건설', category: '최초', docDate: ago(30),
    data: { managementFrom: ago(30), managementTo: dateKey(addDays(now, 150)), majorWork: '교각·거더 단면 보수' },
  }, now);
  const iaItem = insertItem(ia, 1, { workType: '고소작업', location: 'P1~P2 거더 하부', hazards: '추락 및 낙하', incidentType: '추락', frequency: 3, severity: 4, priority: true }, now);
  insertItem(ia, 2, { workType: '콘크리트 면 처리', location: 'A1 교대 전면', hazards: '분진 및 비산물', incidentType: '비래', frequency: 2, severity: 2, priority: false }, now);
  q.run('INSERT INTO record_comments(record_id, item_id, author_id, author_group, body, created_at) VALUES (?,?,?,?,?,?)', ia, iaItem, 'u-admin', 'site_supervisor', '작업 전 TBM에서 추락 방호 상태를 다시 확인하세요.', now);

  const oa = nextId('DOC', 5);
  insertRecord({
    id: oa, siteId: 'site-a', type: 'ongoing_assessment', docNo: 'OA-0001', title: '가양대교 수시 위험성 평가 2회차', company: '한솔건설', category: '수시', docDate: ago(2),
    data: { managementFrom: ago(14), managementTo: today, majorWork: '교각 캡 보수', year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)), round: 2 },
  }, now);
  insertItem(oa, 1, {
    workType: '고소작업', location: 'P1 교각 캡', subject: '발판 설치', hazards: '발판 이탈로 인한 추락', incidentType: '추락', frequency: 4, severity: 4, priority: true,
    reductionMeasures: '발판 고정 상태 일일 점검, 안전대 이중 체결', residualFrequency: 2, residualSeverity: 4, headcount: 6, assignee: '김현장', verifier: '박안전', workFrom: ago(2), workTo: today,
  }, now);

  const ah = nextId('DOC', 5);
  insertRecord({
    id: ah, siteId: 'site-a', type: 'additional_hazard', docNo: 'AH-0001', title: '교각 인접 가설 자재 적치 위험', company: '한솔건설', docDate: ago(3), status: 'issued', actionStatus: 'in_progress', authorCategory: 'safety_manager',
    data: {
      instruction: { content: '교각 인접 구역에 쌓인 가설 자재가 높게 적치되어 있어 즉시 정리하고 전도 방지 조치를 하세요.', location: 'P2 교각 북측' },
      recipients: [{ name: '김현장', company: '한솔건설', position: '공사 팀장' }],
      action: { date: ago(1), actor: '김현장', detail: '자재 적치 높이를 낮추고 결속 작업 진행 중' },
    },
  }, now);
}
