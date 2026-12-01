// 판정 퀴즈: 문제 생성, 서버 채점, 응시 이력. 정답은 제출 전까지 클라이언트에 보내지 않는다.
import crypto from 'node:crypto';
import { config } from '../config/index.js';
import { q, tx } from '../db/index.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';

const { types, cards, quizMembers } = config.training;
const TYPE_KEYS = Object.keys(types);
const quizPolicy = config.policy.quiz;

const shuffle = (a) => {
  const arr = [...a];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

function pickQuestions(only) {
  let pool = [];
  for (const t of TYPE_KEYS) for (let l = 1; l <= 5; l++) pool.push({ t, l });
  if (only) pool = pool.filter((p) => p.t === only);
  const n = quizPolicy.questionCount;
  if (only) return shuffle(pool).slice(0, n);
  const l3 = shuffle(pool.filter((p) => p.l === 3)).slice(0, quizPolicy.level3Count);
  const rest = shuffle(pool.filter((p) => !l3.includes(p))).slice(0, n - l3.length);
  return shuffle([...l3, ...rest]);
}

// 3D 시편은 브라우저에서 그리므로 시편 정보(specimen)는 클라이언트에 전달된다. 채점은 서버에 저장된 답으로만 하며,
// 합격 여부를 접수 제한 같은 강제 조건으로 쓰려면 별도 감독 방식이 필요하다.
const publicQuestion = (r) => ({
  no: r.no,
  type: r.defect_type,
  typeLabel: types[r.defect_type],
  specimen: { type: r.defect_type, level: r.level, seed: r.seed },
  member: r.member,
  measurement: cards[r.defect_type][r.level].measurement,
  accompanying: cards[r.defect_type][r.level].accompanying,
});

export function startAttempt(user, { type, retakeOf } = {}) {
  if (type && !TYPE_KEYS.includes(type)) throw badRequest('알 수 없는 결함 종류입니다.', 'validation');
  if (retakeOf) {
    const prev = q.get('SELECT * FROM quiz_attempts WHERE id = ? AND user_id = ?', retakeOf, user.id);
    if (!prev || prev.status !== 'submitted') throw badRequest('다시 응시할 대상 응시 기록이 없습니다.', 'validation');
  }
  const picked = pickQuestions(type || null);
  const id = crypto.randomUUID();
  tx(() => {
    q.run(
      `INSERT INTO quiz_attempts(id, user_id, status, threshold_percent, policy_version, total, retake_of, started_at)
       VALUES (?,?,?,?,?,?,?,?)`,
      id, user.id, 'in_progress', quizPolicy.passPercent, config.policy.version, picked.length, retakeOf || null, Date.now(),
    );
    picked.forEach((p, i) => {
      const members = quizMembers[p.t];
      q.run(
        'INSERT INTO quiz_questions(attempt_id, no, defect_type, level, seed, member) VALUES (?,?,?,?,?,?)',
        id, i + 1, p.t, p.l, 500 + i * 7 + crypto.randomInt(90), members[crypto.randomInt(members.length)],
      );
    });
  });
  const questions = q.all('SELECT * FROM quiz_questions WHERE attempt_id = ? ORDER BY no', id).map(publicQuestion);
  return { attemptId: id, thresholdPercent: quizPolicy.passPercent, thresholdStatus: config.policy.status, questions };
}

function getOwnAttempt(user, id) {
  const a = q.get('SELECT * FROM quiz_attempts WHERE id = ? AND user_id = ?', id, user.id);
  if (!a) throw notFound('응시 기록을 찾을 수 없습니다.');
  return a;
}

const attemptSummary = (a) => ({
  id: a.id,
  status: a.status,
  total: a.total,
  correct: a.correct,
  percent: a.percent === null ? null : Math.round(a.percent * 10) / 10,
  thresholdPercent: a.threshold_percent,
  passed: a.passed === null ? null : Boolean(a.passed),
  retakeOf: a.retake_of,
  startedAt: a.started_at,
  submittedAt: a.submitted_at,
});

/** 제출된 응시의 결과. 오답에 대해서만 해설을 포함한다. */
function resultOf(a) {
  const rows = q.all('SELECT * FROM quiz_questions WHERE attempt_id = ? ORDER BY no', a.id);
  const byType = {};
  const wrong = [];
  for (const r of rows) {
    byType[r.defect_type] ||= { total: 0, correct: 0, label: types[r.defect_type] };
    byType[r.defect_type].total++;
    if (r.answer === r.level) byType[r.defect_type].correct++;
    else {
      const c = cards[r.defect_type][r.level];
      wrong.push({
        no: r.no, type: r.defect_type, typeLabel: types[r.defect_type], member: r.member, seed: r.seed,
        correctLevel: r.level, answer: r.answer,
        explanation: { boundary: c.boundary, observe: c.observe, response: c.response, risk: c.risk },
        chosen: r.answer ? { measurement: cards[r.defect_type][r.answer].measurement, accompanying: cards[r.defect_type][r.answer].accompanying } : null,
      });
    }
  }
  return { ...attemptSummary(a), byType, wrong };
}

export function submitAttempt(user, id, body) {
  const a = getOwnAttempt(user, id);
  if (a.status === 'submitted') return resultOf(a);

  const answers = body.answers;
  if (!Array.isArray(answers) || answers.length !== a.total) throw badRequest(`답안은 ${a.total}개여야 합니다.`, 'validation');
  if (answers.some((v) => v !== null && !(Number.isInteger(v) && v >= 1 && v <= 5))) throw badRequest('답안은 1~5 사이 정수여야 합니다.', 'validation');

  return tx(() => {
    const fresh = q.get('SELECT status FROM quiz_attempts WHERE id = ?', id);
    if (fresh.status === 'submitted') throw conflict('이미 제출된 응시입니다.', 'already_submitted');
    answers.forEach((v, i) => q.run('UPDATE quiz_questions SET answer = ? WHERE attempt_id = ? AND no = ?', v, id, i + 1));
    const correct = q.get('SELECT COUNT(*) AS n FROM quiz_questions WHERE attempt_id = ? AND answer = level', id).n;
    // 반올림하지 않은 비율로 합격선과 비교한다. 정수 곱셈으로 비교해 오차를 피한다.
    const percent = (correct / a.total) * 100;
    const passed = correct * 100 >= a.threshold_percent * a.total;
    q.run(
      "UPDATE quiz_attempts SET status = 'submitted', correct = ?, percent = ?, passed = ?, submitted_at = ? WHERE id = ?",
      correct, percent, passed ? 1 : 0, Date.now(), id,
    );
    return resultOf(q.get('SELECT * FROM quiz_attempts WHERE id = ?', id));
  });
}

export const getAttemptResult = (user, id) => {
  const a = getOwnAttempt(user, id);
  if (a.status !== 'submitted') throw conflict('아직 제출되지 않은 응시입니다.', 'not_submitted');
  return resultOf(a);
};

export const listAttempts = (user) => q
  .all("SELECT * FROM quiz_attempts WHERE user_id = ? AND status = 'submitted' ORDER BY submitted_at DESC LIMIT 100", user.id)
  .map(attemptSummary);

export function trainingPayload() {
  const { quizMembers: _omit, ...rest } = config.training;
  return rest;
}
