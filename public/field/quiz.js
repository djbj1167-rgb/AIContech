// 판정 퀴즈: 서버가 문제를 만들고 채점한다. 결과와 응시 이력은 모두 서버에 저장된다.
import { get, post } from '/shared/api.js';
import { cfg, levelColor, levelName } from '/shared/config.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { fmtDateTime } from '/shared/format.js';
import { Specimen } from '/shared/three/specimen.js';

export async function mount(root, ctx) {
  root.innerHTML = `<section class="view" id="quiz">
    <div class="vwrap"><div class="viewer" id="v-quiz"></div><div class="vtools" id="quizTools"></div>
      <div class="vhint">시편을 돌려 보고 1~5단계를 판정하세요</div></div>
    <aside class="side right" id="quizPanel"></aside></section>`;
  const sp = new Specimen($('#v-quiz'), $('#quizTools'));
  const panel = $('#quizPanel');
  let disposed = false;
  const S = { attempt: null, i: 0, answers: [], busy: false };
  const types = cfg.types;

  async function home() {
    S.attempt = null;
    const { attempts } = await get('/api/field/quiz/attempts');
    if (disposed) return;
    const th = cfg.policy.quiz.passPercent;
    render(panel, h`
      <h2>1~5단계 판정 퀴즈</h2>
      <div class="card">시편을 보고 결함 단계를 판정합니다. 모든 문항에 답한 뒤 제출하면 서버가 채점합니다.<br>
        <span class="note">합격선 <b>${th}%</b> 이상 · 문항 ${cfg.policy.quiz.questionCount}개${cfg.policy.status === 'example' ? ' · 합격선은 승인 전 예시 값입니다.' : ''}</span></div>
      <div class="chips" style="margin:10px 0"><button class="btn pri" data-start="">전체 유형으로 시작</button></div>
      <div class="chips">${Object.keys(types).map((k) => h`<button class="btn" data-start="${k}">${types[k]} 집중</button>`)}</div>
      <h3>내 응시 기록</h3>
      ${attempts.length ? h`<table class="tbl"><thead><tr><th>제출 시각</th><th>정답</th><th>결과</th></tr></thead><tbody>
        ${attempts.map((a) => h`<tr class="row" data-attempt="${a.id}"><td>${fmtDateTime(a.submittedAt)}${a.retakeOf ? h` <span class="pill">재응시</span>` : ''}</td><td>${a.correct}/${a.total} (${a.percent}%)</td>
          <td><span class="badge" style="background:${a.passed ? '#16a34a' : '#dc2626'}">${a.passed ? '합격' : '불합격'}</span></td></tr>`)}</tbody></table>` : h`<div class="note">아직 응시 기록이 없습니다.</div>`}`);
  }

  async function start(type, retakeOf) {
    if (S.busy) return;
    S.busy = true;
    try {
      const a = await post('/api/field/quiz/attempts', { type: type || undefined, retakeOf });
      S.attempt = a; S.i = 0; S.answers = Array(a.questions.length).fill(null);
      question();
    } catch (e) { toast(e.message); } finally { S.busy = false; }
  }

  function question() {
    const { questions, thresholdPercent } = S.attempt;
    const q = questions[S.i];
    sp.show(q.specimen.type, q.specimen.level, q.specimen.seed);
    const done = S.answers.filter((a) => a !== null).length;
    render(panel, h`
      <h2>1~5단계 판정 퀴즈</h2>
      <div class="note">문제 ${S.i + 1} / ${questions.length} · 답한 문제 ${done}개 · 합격선 ${thresholdPercent}%</div>
      <div class="prog"><i style="width:${(S.i / questions.length) * 100}%"></i></div>
      <div class="card"><div class="kv"><b>부재</b><span>${q.member}</span><b>결함 유형</b><span>${q.typeLabel}</span><b>측정치</b><span>${q.measurement}</span><b>동반 현상</b><span>${q.accompanying}</span></div></div>
      <div class="note">왼쪽 3D 시편을 돌려보며 판정하세요. 균열폭 게이지 스티커로 크기를 비교할 수 있습니다.</div>
      <div class="qopt">${[1, 2, 3, 4, 5].map((l) => h`<button data-a="${l}" class="${S.answers[S.i] === l ? 'sel' : ''}"><span style="color:${levelColor(l)};font-size:18px">${l}</span><small>${levelName(l)}</small></button>`)}</div>
      <div class="chips"><button class="btn" data-go="-1" ${S.i === 0 ? 'disabled' : ''}>이전 문제</button>
        ${S.i + 1 < questions.length ? h`<button class="btn" data-go="1">다음 문제</button>` : ''}
        <button class="btn pri" data-submit="1" ${done === questions.length ? '' : 'disabled'}>제출하고 채점</button></div>
      <p class="note" style="margin-top:8px">정답과 해설은 제출 후에 표시됩니다.</p>`);
  }

  async function submit() {
    if (S.busy) return;
    S.busy = true;
    try {
      const r = await post(`/api/field/quiz/attempts/${S.attempt.attemptId}/submit`, { answers: S.answers });
      result(r);
    } catch (e) { toast(e.message); } finally { S.busy = false; }
  }

  function result(r) {
    const pct = r.percent;
    render(panel, h`
      <h2>퀴즈 결과</h2>
      <div class="card" style="text-align:center">
        <div style="font-size:34px;font-weight:800;color:var(--ac)">${r.correct} / ${r.total}</div>
        <div class="note">정답률 ${pct}% · 합격선 ${r.thresholdPercent}%</div>
        <div style="margin-top:8px"><span class="badge" style="background:${r.passed ? '#16a34a' : '#dc2626'};font-size:14px">${r.passed ? '합격' : '불합격'}</span></div></div>
      ${r.passed ? '' : h`<div class="banner" style="margin-top:10px">합격선에 미달했습니다. 기록은 저장되었고, 학습카드를 복습한 뒤 다시 응시할 수 있습니다.</div>`}
      <h3>결함 유형별 정답률 (이번 회차)</h3>
      ${Object.entries(r.byType).map(([k, v]) => {
        const p = (v.correct / v.total) * 100;
        return h`<div style="margin:6px 0"><div style="display:flex;justify-content:space-between"><span>${v.label}</span><span>${v.correct}/${v.total}</span></div><div class="bar"><i style="width:${p}%;background:${p >= 70 ? 'var(--l1)' : p >= 40 ? 'var(--l3)' : 'var(--l4)'}"></i></div></div>`;
      })}
      ${r.wrong.length ? h`<h3>오답 해설</h3>${r.wrong.map((w) => h`<div class="card note"><b>${w.typeLabel} · 정답 ${w.correctLevel}단계</b> (선택 ${w.answer ?? '없음'}${w.answer ? '단계' : ''})<br>
          <b>단계 경계:</b> ${w.explanation.boundary}<br><b>관찰 포인트:</b> ${w.explanation.observe}<br><b>대응:</b> ${w.explanation.response}
          ${w.chosen ? h`<br><b>선택한 ${w.answer}단계 기준:</b> ${w.chosen.measurement} / ${w.chosen.accompanying}` : ''}
          <br><button class="btn" style="margin-top:6px" data-card="${w.type}/${w.correctLevel}">학습카드로 복습</button></div>`)}` : h`<div class="card">모두 정답입니다.</div>`}
      <div class="chips" style="margin-top:12px">
        <button class="btn pri" data-start="">새 퀴즈</button>
        ${r.passed ? '' : h`<button class="btn warn" data-retake="${r.id}">다시 응시</button>`}
        <button class="btn" data-home="1">기록 보기</button></div>`);
  }

  on(panel, 'click', 'button', async (b) => {
    if (b.dataset.start !== undefined) start(b.dataset.start || null);
    else if (b.dataset.retake) start(null, b.dataset.retake);
    else if (b.dataset.a) { S.answers[S.i] = Number(b.dataset.a); if (S.i + 1 < S.attempt.questions.length) S.i++; question(); }
    else if (b.dataset.go) { S.i += Number(b.dataset.go); question(); }
    else if (b.dataset.submit) submit();
    else if (b.dataset.card) ctx.navigate(`learn/${b.dataset.card}`);
    else if (b.dataset.home) home();
  });
  on(panel, 'click', 'tr[data-attempt]', async (tr) => {
    try { result(await get(`/api/field/quiz/attempts/${tr.dataset.attempt}`)); } catch (e) { toast(e.message); }
  });

  const initial = ctx.params[0];
  if (initial && cfg.types[initial]) await start(initial); else await home();
  return () => { disposed = true; sp.dispose(); };
}
