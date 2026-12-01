import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { Client, PNG, bridgeLocation, newRequestId, startTestServer, waitAnalysis } from './helpers.js';

let srv;
const clients = {};

async function as(name, loginId, password) {
  const c = new Client(srv.base);
  await c.login(loginId, password);
  clients[name] = c;
  return c;
}

const submit = (c, extra = {}) => c.post('/api/field/submissions', {
  siteId: 'site-a', clientRequestId: newRequestId(), photos: [PNG], ...bridgeLocation, ...extra,
});

before(async () => {
  srv = await startTestServer();
  await as('admin', 'admin', 'test-admin-pw');
  await as('adminA', 'admin-a', 'test-admin-pw');
  await as('w1', 'worker1', 'test-field-pw');
  await as('w2', 'worker2', 'test-field-pw');
  await as('w3', 'worker3', 'test-field-pw');
});
after(async () => { await srv.close(); });

describe('인증과 역할 (COM-01, COM-02)', () => {
  test('잘못된 비밀번호는 거절한다', async () => {
    const r = await new Client(srv.base).post('/api/auth/login', { loginId: 'admin', password: 'wrong' });
    assert.equal(r.status, 401);
  });

  test('로그인하지 않으면 API가 401을 돌려준다', async () => {
    const c = new Client(srv.base);
    assert.equal((await c.get('/api/admin/dashboard')).status, 401);
    assert.equal((await c.get('/api/field/submissions')).status, 401);
  });

  test('작업자는 관리자 API를 호출할 수 없다', async () => {
    for (const url of ['/api/admin/dashboard', '/api/admin/submissions', '/api/admin/actions', '/api/admin/register', '/api/admin/records?type=near_miss']) {
      assert.equal((await clients.w1.get(url)).status, 403, url);
    }
    assert.equal((await clients.w1.post('/api/admin/submissions/B-01/review', {})).status, 403);
  });

  test('관리자는 작업자 API를 호출할 수 없다', async () => {
    assert.equal((await clients.admin.get('/api/field/submissions')).status, 403);
    assert.equal((await clients.admin.get('/api/field/training')).status, 403);
  });

  test('화면 접근은 역할에 맞게 이동시킨다', async () => {
    const anon = await new Client(srv.base).raw('GET', '/admin');
    assert.equal(anon.status, 302);
    assert.equal(anon.headers.get('location'), '/login');
    const wrong = await clients.w1.raw('GET', '/admin');
    assert.equal(wrong.headers.get('location'), '/field');
    assert.equal((await clients.w1.raw('GET', '/field')).status, 200);
    assert.equal((await clients.admin.raw('GET', '/admin')).status, 200);
  });

  test('폼 형식 본문은 거절한다', async () => {
    const res = await fetch(`${srv.base}/api/field/submissions`, {
      method: 'POST',
      headers: { cookie: clients.w1.cookie, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'siteId=site-a',
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, 'unsupported_media_type');
  });
});

describe('현장 권한 (COM-02)', () => {
  test('작업자는 배정되지 않은 현장에 접수할 수 없다', async () => {
    const r = await submit(clients.w1, { siteId: 'site-b' });
    assert.equal(r.status, 403);
    assert.equal(r.data.error.code, 'site_forbidden');
  });

  test('관리자는 권한 있는 현장만 조회한다', async () => {
    const list = await clients.adminA.get('/api/admin/submissions');
    assert.equal(list.status, 200);
    assert.ok(list.data.submissions.length > 0);
    assert.ok(list.data.submissions.every((s) => s.siteId === 'site-a'));
    assert.equal((await clients.adminA.get('/api/admin/submissions?siteId=site-b')).status, 403);
    assert.equal((await clients.adminA.get('/api/admin/submissions/T-01')).status, 403);
    assert.equal((await clients.adminA.post('/api/admin/submissions/T-01/review', { type: 'crack', level: 1, reason: 'x' })).status, 403);
    assert.equal((await clients.adminA.post('/api/admin/submissions/T-01/stop-work', { confirm: true, reason: 'x' })).status, 403);
  });

  test('다른 현장 관리자는 통계와 평가표에서도 제외된다', async () => {
    const dash = await clients.adminA.get('/api/admin/dashboard');
    assert.deepEqual(dash.data.sites.map((s) => s.id), ['site-a']);
    const reg = await clients.adminA.get('/api/admin/register');
    assert.ok(reg.data.rows.every((r) => r.siteId === 'site-a'));
    const csv = await clients.adminA.raw('GET', '/api/admin/register/export.csv?siteId=site-a');
    assert.equal(csv.status, 200);
    assert.equal((await clients.adminA.raw('GET', '/api/admin/register/export.csv?siteId=site-b')).status, 403);
  });
});

describe('현장 접수와 AI 분석 (USR-04~07)', () => {
  test('사진과 3D 위치를 함께 저장하고 AI 분석 결과를 연결한다', async () => {
    const r = await submit(clients.w1, { locationDesc: 'P2 교각 북측', note: '균열 확인' });
    assert.equal(r.status, 201);
    const s = await waitAnalysis(clients.w1, r.data.submission.id);
    assert.equal(s.analysis.status, 'done');
    assert.equal(s.element, '거더 G1');
    assert.deepEqual(s.pos, bridgeLocation.pos);
    assert.equal(s.photos.length, 1);
    assert.equal(s.analysis.result.isTest, true);
    assert.equal(s.analysis.result.score, s.analysis.result.likelihood * s.analysis.result.severity);
    const photo = await clients.w1.raw('GET', s.photos[0].url);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get('content-type'), 'image/png');
  });

  test('같은 요청 ID로 다시 보내면 접수가 한 건만 만들어진다', async () => {
    const body = { siteId: 'site-a', clientRequestId: newRequestId(), photos: [PNG], ...bridgeLocation };
    const a = await clients.w1.post('/api/field/submissions', body);
    const b = await clients.w1.post('/api/field/submissions', body);
    assert.equal(a.status, 201);
    assert.equal(b.status, 200);
    assert.equal(b.data.duplicate, true);
    assert.equal(a.data.submission.id, b.data.submission.id);
    await waitAnalysis(clients.w1, a.data.submission.id);
    const n = srv.q.get('SELECT COUNT(*) AS n FROM submissions WHERE client_request_id = ?', body.clientRequestId).n;
    assert.equal(n, 1);
    assert.equal(srv.q.get('SELECT COUNT(*) AS n FROM ai_results WHERE submission_id = ?', a.data.submission.id).n, 1);
  });

  test('사진 없음, 잘못된 부재, 범위를 벗어난 좌표, 잘못된 파일은 거절한다', async () => {
    assert.equal((await submit(clients.w1, { photos: [] })).data.error.code, 'photo_required');
    assert.equal((await submit(clients.w1, { element: '없는 부재' })).data.error.code, 'invalid_element');
    assert.equal((await submit(clients.w1, { pos: [500, 0, 0] })).data.error.code, 'invalid_position');
    assert.equal((await submit(clients.w1, { photos: ['data:image/png;base64,AAAAAAAAAAAAAAAAAAAA'] })).data.error.code, 'invalid_photo');
    assert.equal((await submit(clients.w1, { photos: ['data:text/html;base64,PGI+'] })).data.error.code, 'invalid_photo');
  });

  test('작업자는 본인 접수만 볼 수 있다', async () => {
    const r = await submit(clients.w1);
    const id = r.data.submission.id;
    assert.equal((await clients.w3.get(`/api/field/submissions/${id}`)).status, 404);
    assert.equal((await clients.w2.get(`/api/field/submissions/${id}`)).status, 404);
    const photoUrl = r.data.submission.photos[0].url;
    assert.equal((await clients.w3.raw('GET', photoUrl)).status, 404);
    assert.equal((await clients.w2.raw('GET', photoUrl)).status, 404);
    assert.equal((await clients.adminA.raw('GET', photoUrl)).status, 200);
    const mine = await clients.w3.get('/api/field/submissions');
    assert.ok(!mine.data.submissions.some((s) => s.id === id));
  });

  test('관리자는 다른 현장 사진 URL을 직접 열 수 없다', async () => {
    const r = await clients.admin.get('/api/admin/submissions?siteId=site-a');
    const fresh = r.data.submissions.find((s) => !s.sample);
    const detail = await clients.admin.get(`/api/admin/submissions/${fresh.id}`);
    const url = detail.data.submission.photos[0].url;
    srv.q.run("UPDATE files SET site_id = 'site-b' WHERE id = ?", url.split('/').pop());
    assert.equal((await clients.adminA.raw('GET', url)).status, 404);
    srv.q.run("UPDATE files SET site_id = 'site-a' WHERE id = ?", url.split('/').pop());
    assert.equal((await clients.adminA.raw('GET', url)).status, 200);
  });

  test('AI 실패는 접수와 사진을 보존하고 재분석할 수 있다', async () => {
    const r = await submit(clients.w1, { note: '[AI-FAIL] 테스트' });
    const id = r.data.submission.id;
    const s = await waitAnalysis(clients.w1, id);
    assert.equal(s.analysis.status, 'failed');
    assert.equal(s.photos.length, 1);

    const admin = await clients.admin.get(`/api/admin/submissions/${id}`);
    assert.equal(admin.data.submission.attempts[0].status, 'failed');
    assert.equal(admin.data.submission.stopEligibility.reason, 'no_valid_ai');

    const stop = await clients.admin.post(`/api/admin/submissions/${id}/stop-work`, { confirm: true, reason: '테스트' });
    assert.equal(stop.status, 400);
    assert.equal(stop.data.error.code, 'stop_no_valid_ai');

    // 메모를 고쳐 재분석하면 새 시도가 쌓이고 접수는 그대로다.
    srv.q.run('UPDATE submissions SET note = ? WHERE id = ?', '정상', id);
    const re = await clients.admin.post(`/api/admin/submissions/${id}/reanalyze`);
    assert.equal(re.status, 202);
    await waitAnalysis(clients.admin, id, 'admin');
    const after = await clients.admin.get(`/api/admin/submissions/${id}`);
    assert.equal(after.data.submission.analysisStatus, 'done');
    assert.equal(after.data.submission.attempts.length, 2);
    assert.equal(srv.q.get('SELECT COUNT(*) AS n FROM submissions WHERE id = ?', id).n, 1);
  });

  test('AI 응답 형식이 틀리면 실패로 기록하고 증거 부족은 별도 상태다', async () => {
    const bad = await submit(clients.w1, { note: '[AI-INVALID]' });
    const s1 = await waitAnalysis(clients.w1, bad.data.submission.id);
    assert.equal(s1.analysis.status, 'failed');
    const row = srv.q.get('SELECT error_code FROM ai_results WHERE submission_id = ?', bad.data.submission.id);
    assert.equal(row.error_code, 'invalid_response');

    const ins = await submit(clients.w1, { note: '[AI-INSUFFICIENT]' });
    const s2 = await waitAnalysis(clients.w1, ins.data.submission.id);
    assert.equal(s2.analysis.status, 'insufficient');
    assert.ok(s2.analysis.evidenceGaps.length > 0);
  });
});

describe('관리자 검토와 작업 중지 (ADM-04~07)', () => {
  let id;
  before(async () => {
    const r = await submit(clients.w1);
    id = r.data.submission.id;
    await waitAnalysis(clients.w1, id);
  });

  test('AI 판정과 다르게 확정하려면 사유가 필요하고, AI 원본은 보존된다', async () => {
    const detail = (await clients.admin.get(`/api/admin/submissions/${id}`)).data.submission;
    const ai = detail.ai;
    const other = ai.level === 5 ? 4 : ai.level + 1;
    const noReason = await clients.admin.post(`/api/admin/submissions/${id}/review`, { type: ai.defectType, level: other });
    assert.equal(noReason.status, 400);
    assert.equal(noReason.data.error.code, 'reason_required');

    const ok = await clients.admin.post(`/api/admin/submissions/${id}/review`, { type: ai.defectType, level: other, reason: '현장 재확인 결과 단계 조정' });
    assert.equal(ok.status, 200);
    const s = ok.data.submission;
    assert.equal(s.review.level, other);
    assert.equal(s.review.corrected, true);
    assert.equal(s.ai.level, ai.level);
    assert.equal(srv.q.get('SELECT level FROM ai_results WHERE submission_id = ?', id).level, ai.level);
    assert.ok(s.action.dueDate, '처음 확정하면 조치 기한이 제안된다');
    assert.ok(s.history.some((h) => h.event === 'due_suggested'));
  });

  test('작업 중지는 점수 5에서 거절하고 6에서 한 번만 기록한다', async () => {
    const setScore = (l, sv) => srv.q.run('UPDATE ai_results SET likelihood = ?, severity = ?, risk_score = ? WHERE submission_id = ?', l, sv, l * sv, id);
    const url = `/api/admin/submissions/${id}/stop-work`;

    setScore(1, 5);
    const low = await clients.admin.post(url, { confirm: true, reason: '테스트' });
    assert.equal(low.status, 400);
    assert.equal(low.data.error.code, 'stop_below_threshold');
    const view = (await clients.admin.get(`/api/admin/submissions/${id}`)).data.submission;
    assert.equal(view.stopEligibility.allowed, false);

    setScore(2, 3);
    assert.equal((await clients.admin.post(url, { reason: '확인 없음' })).data.error.code, 'confirm_required');
    assert.equal((await clients.admin.post(url, { confirm: true, reason: '' })).status, 400);
    assert.equal((await clients.adminA.post(url, { confirm: true, reason: '다른 관리자' })).status, 201, '같은 현장 관리자는 가능');
    const dup = await clients.admin.post(url, { confirm: true, reason: '중복 요청' });
    assert.equal(dup.status, 200);
    assert.equal(dup.data.duplicate, true);
    assert.equal(srv.q.get('SELECT COUNT(*) AS n FROM work_stops WHERE submission_id = ?', id).n, 1);

    const mine = (await clients.w1.get(`/api/field/submissions/${id}`)).data.submission;
    assert.equal(mine.stop.reason, '다른 관리자');
  });

  test('작업자는 작업 중지를 확정할 수 없다', async () => {
    assert.equal((await clients.w1.post(`/api/admin/submissions/${id}/stop-work`, { confirm: true, reason: 'x' })).status, 403);
  });

  test('이미 완료된 조치와 별개로 작업 중지가 표시된다', async () => {
    const list = await clients.admin.get('/api/admin/submissions?stop=stopped');
    assert.ok(list.data.submissions.some((s) => s.id === id && s.stopped));
  });
});

describe('조치 관리 (ADM-08, ADM-09)', () => {
  let id;
  before(async () => {
    const r = await submit(clients.w1);
    id = r.data.submission.id;
    await waitAnalysis(clients.w1, id);
  });

  test('담당자·계획·기한 변경은 이력에 남는다', async () => {
    const r = await clients.admin.patch(`/api/admin/actions/${id}`, { assignee: '최보수', plan: '단면 보수', dueDate: '2030-01-15' });
    assert.equal(r.status, 200);
    const ev = r.data.submission.history.filter((h) => h.event === 'action_updated').at(-1);
    assert.equal(ev.detail.assignee.to, '최보수');
    assert.equal(ev.detail.due_date.to, '2030-01-15');
    assert.equal((await clients.admin.patch(`/api/admin/actions/${id}`, { dueDate: '2030-02-31' })).status, 400);
  });

  test('완료하려면 조치 후 사진이 1장 이상 필요하다', async () => {
    assert.equal((await clients.admin.post(`/api/admin/actions/${id}/start`)).data.submission.action.status, 'in_progress');
    const none = await clients.admin.post(`/api/admin/actions/${id}/complete`, { note: '완료', photos: [] });
    assert.equal(none.status, 400);
    assert.equal(none.data.error.code, 'after_photo_required');
    const ok = await clients.admin.post(`/api/admin/actions/${id}/complete`, { note: '보수 완료', photos: [PNG] });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.submission.action.status, 'completed');
    assert.equal(ok.data.submission.afterPhotos.length, 1);
    const again = await clients.admin.post(`/api/admin/actions/${id}/complete`, { note: '재요청', photos: [PNG] });
    assert.equal(again.data.submission.afterPhotos.length, 1, '중복 완료 요청은 사진을 추가하지 않는다');
    assert.equal((await clients.admin.patch(`/api/admin/actions/${id}`, { assignee: '다른 사람' })).status, 409);
  });

  test('상태·등급·기한 초과 필터', async () => {
    const done = await clients.admin.get('/api/admin/actions?status=completed');
    assert.ok(done.data.actions.length >= 1 && done.data.actions.every((a) => a.action.status === 'completed'));
    const late = await clients.admin.get('/api/admin/actions?status=overdue');
    assert.ok(late.data.actions.length >= 1 && late.data.actions.every((a) => a.action.overdue));
    const high = await clients.admin.get('/api/admin/actions?grade=high');
    assert.ok(high.data.actions.every((a) => a.effective?.grade?.key === 'high'));
    assert.equal((await clients.admin.get('/api/admin/actions?status=bogus')).status, 400);
  });
});

describe('안전 교육 퀴즈 (USR-01~03)', () => {
  const answerAll = (attemptId, wrongCount) => {
    const rows = srv.q.all('SELECT no, level FROM quiz_questions WHERE attempt_id = ? ORDER BY no', attemptId);
    return rows.map((r, i) => (i < wrongCount ? (r.level === 1 ? 2 : 1) : r.level));
  };

  test('학습 카드에 위험 설명과 대응 지침이 있다', async () => {
    const t = (await clients.w1.get('/api/field/training')).data;
    assert.equal(Object.keys(t.cards).length, 5);
    for (const type of Object.keys(t.cards)) {
      for (let l = 1; l <= 5; l++) {
        const c = t.cards[type][l];
        assert.ok(c.risk && c.response && c.observe && c.boundary, `${type} ${l}`);
      }
    }
  });

  test('문제 응답에 정답이 들어 있지 않다', async () => {
    const r = await clients.w1.post('/api/field/quiz/attempts');
    assert.equal(r.status, 201);
    assert.equal(r.data.questions.length, 10);
    assert.ok(r.data.questions.every((q) => q.level === undefined && q.answer === undefined));
  });

  test('합격선 정확히 70%는 합격, 그보다 낮으면 불합격이며 재응시는 별도 기록이다', async () => {
    const a1 = (await clients.w3.post('/api/field/quiz/attempts')).data;
    const pass = await clients.w3.post(`/api/field/quiz/attempts/${a1.attemptId}/submit`, { answers: answerAll(a1.attemptId, 3) });
    assert.equal(pass.data.correct, 7);
    assert.equal(pass.data.passed, true);
    assert.equal(pass.data.wrong.length, 3);

    const a2 = (await clients.w3.post('/api/field/quiz/attempts', { retakeOf: a1.attemptId })).data;
    const fail = await clients.w3.post(`/api/field/quiz/attempts/${a2.attemptId}/submit`, { answers: answerAll(a2.attemptId, 4) });
    assert.equal(fail.data.correct, 6);
    assert.equal(fail.data.passed, false);
    assert.equal(fail.data.retakeOf, a1.attemptId);

    const a3 = (await clients.w3.post('/api/field/quiz/attempts', { retakeOf: a2.attemptId })).data;
    await clients.w3.post(`/api/field/quiz/attempts/${a3.attemptId}/submit`, { answers: answerAll(a3.attemptId, 0) });

    const hist = (await clients.w3.get('/api/field/quiz/attempts')).data.attempts;
    assert.equal(hist.length, 3);
    assert.deepEqual(hist.map((h) => h.passed).sort(), [false, true, true]);
  });

  test('제출한 응시는 다시 채점되지 않고, 남의 응시는 볼 수 없다', async () => {
    const a = (await clients.w1.post('/api/field/quiz/attempts')).data;
    const first = await clients.w1.post(`/api/field/quiz/attempts/${a.attemptId}/submit`, { answers: answerAll(a.attemptId, 0) });
    const second = await clients.w1.post(`/api/field/quiz/attempts/${a.attemptId}/submit`, { answers: Array(10).fill(1) });
    assert.equal(second.data.correct, first.data.correct);
    assert.equal((await clients.w2.get(`/api/field/quiz/attempts/${a.attemptId}`)).status, 404);
    assert.equal((await clients.w1.post(`/api/field/quiz/attempts/${a.attemptId}/submit`, { answers: [1] })).status, 200);
  });
});

describe('위험성 평가표와 내보내기 (ADM-10, ADM-11)', () => {
  test('화면과 CSV가 같은 값을 쓰고 확정 전 항목은 대기로 표시한다', async () => {
    const reg = (await clients.admin.get('/api/admin/register')).data;
    assert.equal(reg.title, '위험성 평가표');
    const csvRes = await clients.admin.raw('GET', '/api/admin/register/export.csv');
    const bytes = Buffer.from(await csvRes.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM');
    const text = bytes.toString('utf8');
    assert.ok(text.includes('확정 대기'));
    const lines = text.trim().split('\r\n');
    assert.equal(lines.length, reg.rows.length + 1);
    assert.equal(lines[0].replace('\ufeff', ''), reg.columns.map((c) => `"${c.label}"`).join(','));
    const first = reg.rows[0];
    for (const c of reg.columns) assert.ok(text.includes(String(first.cells[c.key]).replace(/"/g, '""')), c.key);
    assert.ok(reg.rows.filter((r) => r.pending).every((r) => r.cells.finalClass === '확정 대기' && r.cells.finalRisk === '확정 대기'));
  });
});

describe('안전 자료 (ADM-02, ADM-03, MAT-01~09)', () => {
  test('아차사고 등록·수정·검색', async () => {
    const c = await clients.admin.post('/api/admin/records', {
      type: 'near_miss', siteId: 'site-a', title: '테스트 아차사고', docDate: '2030-03-01', category: '낙하', workType: '고소작업',
      incidentSite: 'A2 교대', hazards: '낙하 위험', reductionMeasures: '통제',
    });
    assert.equal(c.status, 201);
    const rec = c.data.record;
    assert.match(rec.docNo, /^NM-\d+$/);
    const byNo = await clients.admin.get(`/api/admin/records?type=near_miss&q=${rec.docNo}`);
    assert.equal(byNo.data.count, 1);
    assert.equal(byNo.data.records[0].data.hazards, '낙하 위험');
    const byDate = await clients.admin.get('/api/admin/records?type=near_miss&dateFrom=2030-03-01&dateTo=2030-03-01&incidentSite=교대');
    assert.equal(byDate.data.count, 1);
    const up = await clients.admin.put(`/api/admin/records/${rec.id}`, { ...rec, title: '수정된 제목', data: undefined, incidentSite: 'A2 교대', hazards: '수정', reductionMeasures: '통제' });
    assert.equal(up.data.record.title, '수정된 제목');
    assert.ok(up.data.record.history.some((h) => h.event === 'record_updated'));
    assert.equal((await clients.adminA.get(`/api/admin/records?type=near_miss&siteId=site-b`)).status, 403);
    assert.equal((await clients.w1.get(`/api/admin/records/${rec.id}`)).status, 403);
  });

  test('같은 문서번호는 중복 등록할 수 없다', async () => {
    const body = { type: 'near_miss', siteId: 'site-a', docNo: 'DUP-1', title: 'a', docDate: '2030-03-01' };
    assert.equal((await clients.admin.post('/api/admin/records', body)).status, 201);
    const again = await clients.admin.post('/api/admin/records', body);
    assert.equal(again.status, 409);
  });

  test('안전작업허가서는 요청과 완료를 한 문서에서 저장한다', async () => {
    const created = await clients.admin.post('/api/admin/records', {
      type: 'work_permit', siteId: 'site-a', title: '허가 테스트', docDate: '2030-04-01',
      data: { request: { workContent: '고소작업', workFrom: '2030-04-02', workTo: '2030-04-03' } },
    });
    assert.equal(created.data.record.status, 'requested');
    const id = created.data.record.id;
    const done = await clients.admin.put(`/api/admin/records/${id}`, {
      title: '허가 테스트', docDate: '2030-04-01',
      data: { request: { workContent: '고소작업', workFrom: '2030-04-02', workTo: '2030-04-03' }, completion: { completedOn: '2030-04-03', result: '완료' } },
    });
    assert.equal(done.data.record.status, 'completed');
    assert.equal(done.data.record.data.request.workContent, '고소작업');
    assert.equal(done.data.record.id, id);
  });

  test('위험성 평가: 항목 점수·등급, 의견, 첨부', async () => {
    const created = await clients.admin.post('/api/admin/records', {
      type: 'ongoing_assessment', siteId: 'site-a', title: '수시 평가', docDate: '2030-05-01', category: '수시', company: '한솔건설',
      data: { year: 2030, month: 5, round: 1, managementFrom: '2030-05-01', managementTo: '2030-05-31', majorWork: '보수' },
    });
    assert.equal(created.status, 201);
    const id = created.data.record.id;
    const item = await clients.admin.post(`/api/admin/records/${id}/items`, {
      workType: '고소작업', location: 'P1', hazards: '추락', incidentType: '추락', frequency: 4, severity: 4, priority: true,
      reductionMeasures: '안전대', residualFrequency: 2, residualSeverity: 3, headcount: 5, assignee: '김현장', verifier: '박안전',
    });
    const it = item.data.record.items[0];
    assert.equal(it.score, 16);
    assert.equal(it.grade, '높음');
    assert.equal(it.residualScore, 6);
    assert.equal(it.residualGrade, '보통');
    assert.equal((await clients.admin.post(`/api/admin/records/${id}/items`, { frequency: 9, severity: 1 })).status, 400);

    const cm = await clients.admin.post(`/api/admin/records/${id}/items/${it.id}/comments`, { group: 'safety_manager', body: '확인했습니다' });
    assert.equal(cm.data.record.items[0].comments[0].group, 'safety_manager');
    assert.ok(cm.data.record.items[0].comments[0].createdAt);

    const flt = await clients.admin.get('/api/admin/records?type=ongoing_assessment&year=2030&month=5&round=1&priority=true&company=한솔');
    assert.equal(flt.data.count, 1);
    const none = await clients.admin.get('/api/admin/records?type=ongoing_assessment&year=2030&month=6');
    assert.equal(none.data.count, 0);

    const file = Buffer.from(PNG.split(',')[1], 'base64');
    const up = await clients.admin.raw('POST', `/api/admin/records/${id}/attachments?category=signature_photo&itemId=${it.id}&name=${encodeURIComponent('서명부.png')}`, { rawBody: file });
    assert.equal(up.status, 201);
    const att = (await up.json()).record.attachments[0];
    assert.equal(att.category, 'signature_photo');
    assert.equal((await clients.admin.raw('GET', `${att.url}?download=1`)).status, 200);
    assert.equal((await clients.adminA.raw('GET', att.url)).status, 200);
    srv.q.run("UPDATE files SET site_id = 'site-b' WHERE id = ?", att.id);
    assert.equal((await clients.adminA.raw('GET', att.url)).status, 404);
    assert.equal((await clients.w1.raw('GET', att.url)).status, 404);

    const bad = await clients.admin.raw('POST', `/api/admin/records/${id}/attachments?category=signature_photo&name=x.html`, { rawBody: Buffer.from('<html>hello world!</html>') });
    assert.equal(bad.status, 400);
    const badCat = await clients.admin.raw('POST', `/api/admin/records/${id}/attachments?category=nope&name=x.png`, { rawBody: file });
    assert.equal(badCat.status, 400);
  });

  test('추가 위험 요인: AI 검토 후 원본과 검토 결과를 함께 보존한다', async () => {
    const created = await clients.admin.post('/api/admin/records', {
      type: 'additional_hazard', siteId: 'site-a', title: '자재 적치', docDate: '2030-06-01', company: '한솔건설', issueStatus: 'issued',
      authorCategory: 'safety_manager', actionStatus: 'none', data: { instruction: { content: '적치 높이 조정' } },
    });
    const id = created.data.record.id;
    const ai = await clients.admin.post(`/api/admin/records/${id}/ai-review`);
    assert.equal(ai.status, 201);
    const result = ai.data.record.aiResults[0];
    assert.equal(result.status, 'done');
    assert.equal(result.isTest, true);
    const rv = await clients.admin.post(`/api/admin/records/${id}/hazard-review`, { aiResultId: result.id, outcome: 'accepted', rationale: '내용 타당' });
    assert.equal(rv.status, 201);
    const rec = rv.data.record;
    assert.equal(rec.aiReviews[0].rationale, '내용 타당');
    assert.deepEqual(rec.aiResults[0].original, result.original);
    assert.equal((await clients.admin.post(`/api/admin/records/${id}/hazard-review`, { aiResultId: result.id, outcome: 'bogus', rationale: 'x' })).status, 400);

    const up = await clients.admin.put(`/api/admin/records/${id}`, {
      title: '자재 적치', docDate: '2030-06-01', issueStatus: 'issued', authorCategory: 'safety_manager', actionStatus: 'done',
      data: { instruction: { content: '적치 높이 조정' }, action: { date: '2030-06-02', actor: '김현장', detail: '정리 완료' } },
    });
    assert.equal(up.data.record.actionStatus, 'done');
    const f = await clients.admin.get('/api/admin/records?type=additional_hazard&actionStatus=done&issueStatus=issued&authorCategory=safety_manager');
    assert.ok(f.data.records.some((r) => r.id === id));
  });

  test('CSV 내보내기는 권한 범위의 선택 문서만 포함한다', async () => {
    const all = await clients.admin.get('/api/admin/records?type=near_miss');
    const ids = all.data.records.slice(0, 1).map((r) => r.id);
    const res = await clients.admin.raw('GET', `/api/admin/records/export.csv?type=near_miss&ids=${ids.join(',')}`);
    const lines = (await res.text()).trim().split('\r\n');
    assert.equal(lines.length, 2);
    const resB = await clients.adminA.raw('GET', '/api/admin/records/export.csv?type=near_miss&siteId=site-b');
    assert.equal(resB.status, 403);
  });
});

describe('대시보드 (ADM-01)', () => {
  test('현장별 결함 수와 조치 상태, 핀을 같은 데이터에서 만든다', async () => {
    const d = (await clients.admin.get('/api/admin/dashboard?siteId=site-a')).data;
    const a = d.sites.find((s) => s.id === 'site-a');
    assert.equal(d.pins.length, a.total);
    const levelSum = Object.values(a.levels).reduce((x, y) => x + y, 0);
    assert.equal(levelSum, a.total);
    assert.equal(a.actions.received + a.actions.inProgress + a.actions.completed, a.total);
  });
});
