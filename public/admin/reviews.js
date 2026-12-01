// AI 판정 검토: 접수 목록에서 AI 결과를 확인·수정하고 작업 중지와 재분석을 처리한다.
import { get } from '/shared/api.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { ACTION_LABEL, analysisBadge, fmtDateTime, gradeBadge, levelBadge, modelLabel, testBadge, typeLabel } from '/shared/format.js';
import { openSubmissionModal } from './submission-modal.js';

export async function mount(root, ctx) {
  root.innerHTML = '<div class="page" id="reviews"></div>';
  const page = $('#reviews');
  const F = { analysis: '', review: '', stop: '', q: '' };
  let list = [];
  let gone = false;

  async function load() {
    const p = new URLSearchParams();
    if (ctx.siteId) p.set('siteId', ctx.siteId);
    for (const [k, v] of Object.entries(F)) if (v) p.set(k, v);
    ({ submissions: list } = await get(`/api/admin/submissions?${p}`));
    if (!gone) draw();
  }

  const chip = (k, v, label) => h`<button class="btn ${F[k] === v ? 'on' : ''}" data-f="${k}:${v}">${label}</button>`;

  function draw() {
    const needs = list.filter((s) => !s.reviewed && s.analysisStatus === 'done').length;
    const problems = list.filter((s) => s.analysisStatus === 'failed' || s.analysisStatus === 'insufficient').length;
    const eligible = list.filter((s) => s.stopEligible).length;
    render(page, h`
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap"><h2 style="margin:0;font-size:18px;color:var(--tx)">AI 판정 검토</h2>
        <span class="note">작업자가 제출한 사진의 AI 분류·위험성 평가를 확인하고, 필요하면 수정하거나 작업 중지를 확정합니다.</span></div>
      <div class="sumgrid"><div class="card"><span class="note">관리자 확인 대기 (AI 완료)</span><b style="color:var(--l3)">${needs}건</b></div>
        <div class="card"><span class="note">분석 실패·정보 부족</span><b style="color:#dc2626">${problems}건</b></div>
        <div class="card"><span class="note">작업 중지 가능 (AI ${cfgMin()}점 이상, 미중지)</span><b>${eligible}건</b></div>
        <div class="card"><span class="note">작업 중지 중</span><b style="color:#dc2626">${list.filter((s) => s.stopped).length}건</b></div></div>
      <div class="filterbar"><input type="text" id="rq" placeholder="접수번호·부재·위치·제출자 검색" value="${F.q}" style="max-width:260px">
        <span class="chips">${chip('analysis', '', '분석 전체')}${chip('analysis', 'done', '분석 완료')}${chip('analysis', 'failed', '분석 실패')}${chip('analysis', 'insufficient', '정보 부족')}${chip('analysis', 'pending', '대기')}</span>
        <span class="chips">${chip('review', '', '검토 전체')}${chip('review', 'pending', '확인 대기')}${chip('review', 'reviewed', '확정됨')}</span>
        <span class="chips">${chip('stop', '', '중지 전체')}${chip('stop', 'stopped', '작업 중지')}</span>
        <span class="note">${list.length}건</span></div>
      ${list.length ? h`<table class="rtable"><thead><tr><th>접수번호</th><th>현장 · 부재</th><th>제출</th><th>AI 분석</th><th>AI 분류</th><th>AI 위험성</th><th>관리자 판정</th><th>작업 중지</th><th>조치</th></tr></thead><tbody>
        ${list.map((s) => h`<tr class="row" data-id="${s.id}" style="cursor:pointer"><td><b>${s.id}</b>${s.sample ? h` <span class="pill">샘플</span>` : ''}</td>
          <td>${s.siteName}<br><span class="note">${modelLabel(s.modelType)} · ${s.element}</span></td>
          <td>${fmtDateTime(s.createdAt)}<br><span class="note">${s.submitterName} · 사진 ${s.photoCount}장</span></td>
          <td>${analysisBadge(s.analysisStatus)}</td>
          <td>${s.ai ? h`${typeLabel(s.ai.type)} ${levelBadge(s.ai.level)} ${testBadge(s.ai.isTest)}` : '-'}</td>
          <td>${s.ai ? h`${s.ai.score}점 ${gradeBadge(s.ai.grade)}` : '-'}</td>
          <td>${s.reviewed ? h`${typeLabel(s.effective.type)} ${levelBadge(s.effective.level)}<br><span class="note">${s.effective.score}점</span>` : h`<span class="pill" style="background:#fef3c7;color:#92400e">${s.analysisStatus === 'done' ? '확인 대기' : '확정 대기'}</span>`}</td>
          <td>${s.stopped ? h`<span class="badge" style="background:#dc2626">중지</span>` : s.stopEligible ? h`<span class="pill" style="background:#fee2e2;color:#991b1b">중지 가능</span>` : '-'}</td>
          <td>${s.action ? ACTION_LABEL[s.action.status] + (s.action.overdue ? ' · 초과' : '') : '-'}</td></tr>`)}</tbody></table>`
    : h`<div class="card note">조건에 맞는 접수가 없습니다.</div>`}`);
  }
  const cfgMin = () => ctx.cfg.policy.stopWorkMinScore;

  on(page, 'click', '[data-f]', (b) => { const [k, v] = b.dataset.f.split(':'); F[k] = v; load().catch((e) => toast(e.message)); });
  on(page, 'click', 'tr[data-id]', (tr) => openSubmissionModal(tr.dataset.id, { onChange: () => load().catch(() => {}) }));
  let t;
  page.addEventListener('input', (e) => {
    if (e.target.id !== 'rq') return;
    clearTimeout(t);
    t = setTimeout(() => { F.q = e.target.value.trim(); load().then(() => { const i = $('#rq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }).catch((err) => toast(err.message)); }, 300);
  });

  try { await load(); } catch (e) { toast(e.message); }
  if (ctx.params[0]) openSubmissionModal(ctx.params[0], { onChange: () => load().catch(() => {}) });
  return () => { gone = true; clearTimeout(t); };
}
