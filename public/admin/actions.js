// 조치 관리: 접수·조치중·완료·기한 초과와 위험성 등급으로 필터링하고, 상세에서 담당자·계획·기한을 편집한다.
import { get } from '/shared/api.js';
import { matrixHtml } from '/shared/components/risk-matrix.js';
import { cfg } from '/shared/config.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { ACTION_LABEL, ddayInfo, levelBadge, modelLabel, typeLabel } from '/shared/format.js';
import { thumbURL } from '/shared/three/paint.js';
import { openSubmissionModal } from './submission-modal.js';

const STATUSES = [['active', '미완료'], ['overdue', '기한 초과'], ['received', '접수'], ['in_progress', '조치중'], ['completed', '완료'], ['', '전체']];

export async function mount(root, ctx) {
  root.innerHTML = '<div class="page" id="act"></div>';
  const page = $('#act');
  const F = { status: 'active', grade: '' };
  let all = [];
  let list = [];
  let gone = false;

  async function load() {
    const base = ctx.siteId ? `siteId=${encodeURIComponent(ctx.siteId)}` : '';
    // 요약 숫자와 매트릭스는 전체 기준, 카드 목록은 필터 기준
    const [a, f] = await Promise.all([
      get(`/api/admin/actions?${base}`),
      get(`/api/admin/actions?${base}${F.status ? `&status=${F.status}` : ''}${F.grade ? `&grade=${F.grade}` : ''}`),
    ]);
    all = a.actions;
    list = f.actions;
    if (!gone) draw();
  }

  const fb = (k, v, t) => h`<button class="btn ${F[k] === v ? 'on' : ''}" data-f="${k}:${v}">${t}</button>`;

  function card(s) {
    const a = s.action;
    const dd = ddayInfo(a);
    const eff = s.effective;
    const photo = s.sample ? thumbURL(s.sample.type, s.sample.level, s.sample.seed, 480, true) : null;
    return h`<div class="acard ${a.overdue ? 'late' : ''} ${a.status === 'completed' ? 'done' : ''}" data-id="${s.id}" tabindex="0">
      <div class="aimg">${photo ? h`<img src="${photo}" alt="샘플 시각화">` : s.photoCount ? h`<span class="noimg">사진 ${s.photoCount}장</span>` : ''}
        <span class="gb" style="background:${eff?.grade?.color ?? '#64748b'}">${eff ? `위험성 ${eff.score} · ${eff.grade.label}` : '위험성 확정 대기'}</span>
        <span class="dd" style="background:${dd.color}">${dd.text}</span></div>
      <div class="abody"><div style="display:flex;justify-content:space-between;gap:6px;align-items:flex-start"><b>${s.id} · ${s.element}</b>${eff ? levelBadge(eff.level) : ''}</div>
        <div class="note">${s.siteName} · ${modelLabel(s.modelType)}${eff ? ` · ${typeLabel(eff.type)}` : ''}</div>
        <div class="chips" style="margin:8px 0"><span class="pill">${ACTION_LABEL[a.status]}</span><span class="pill">기한 ${a.dueDate || '미정'}</span><span class="pill">${a.assignee || '담당자 미지정'}</span>
          ${s.stopped ? h`<span class="pill" style="background:#fee2e2;color:#991b1b">작업 중지</span>` : ''}${s.reviewed ? '' : h`<span class="pill" style="background:#fef3c7;color:#92400e">판정 대기</span>`}${s.sample ? h`<span class="pill">샘플</span>` : ''}</div></div></div>`;
  }

  function draw() {
    const open = all.filter((s) => s.action.status !== 'completed');
    const late = all.filter((s) => s.action.overdue);
    const soon = open.filter((s) => !s.action.overdue && s.action.dueDate && s.action.daysLeft <= 4);
    const done = all.filter((s) => s.action.status === 'completed');
    const ontime = done.filter((s) => !s.action.completedLate);
    const cells = {};
    open.forEach((s) => { if (s.effective) { const k = `${s.effective.likelihood},${s.effective.severity}`; cells[k] = (cells[k] || 0) + 1; } });
    const byGrade = cfg.policy.bands.map((b) => ({ b, n: open.filter((s) => s.effective?.grade?.key === b.key).length }));
    const pending = open.filter((s) => !s.effective).length;

    render(page, h`
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap"><h2 style="margin:0;font-size:18px;color:var(--tx)">조치 관리</h2>
        <span class="note">AI 판정을 확정하면 위험성 등급에 따라 조치 기한이 제안되고, 담당자·계획·기한은 상세에서 편집합니다.</span></div>
      ${late.length ? h`<div class="banner">조치 기한이 지난 건이 ${late.length}건 있습니다. 위험성이 높은 순서로 우선 조치하세요.</div>` : ''}
      <div class="sumgrid"><div class="card"><span class="note">미완료</span><b>${open.length}건</b></div><div class="card"><span class="note">기한 초과</span><b style="color:#dc2626">${late.length}건</b></div>
        <div class="card"><span class="note">3일 내 마감</span><b style="color:#ea580c">${soon.length}건</b></div><div class="card"><span class="note">조치 완료</span><b style="color:#16a34a">${done.length}건</b></div>
        <div class="card"><span class="note">기한 내 완료율</span><b>${done.length ? `${Math.round((ontime.length / done.length) * 100)}%` : '-'}</b></div></div>
      <div style="display:grid;grid-template-columns:minmax(260px,360px) 1fr;gap:16px;margin-bottom:16px" class="arow">
        <div class="card"><b>미완료 위험성 분포</b><div class="note" style="margin:4px 0 8px">셀 숫자 = 해당 위험성의 미완료 건수${pending ? ` · 판정 대기 ${pending}건 제외` : ''}</div>${matrixHtml(cells, null, false)}</div>
        <div class="card"><b>등급별 조치 기한 기준 (미완료 건수)</b>${cfg.policy.status === 'example' ? h`<span class="pill" style="margin-left:6px">예시 값 · 승인 전</span>` : ''}
          <table class="tbl" style="margin-top:8px"><thead><tr><th>등급</th><th>위험성 점수</th><th>조치 기한</th><th>미완료</th></tr></thead><tbody>
            ${byGrade.map(({ b, n }) => h`<tr><td><span class="badge" style="background:${b.color}">${b.label}</span></td><td>${b.min}점 이상</td><td>${b.text}</td><td><b>${n}건</b></td></tr>`)}
            <tr><td><span class="badge" style="background:#64748b">판정 대기</span></td><td>-</td><td>판정 확정 후 제안</td><td><b>${pending}건</b></td></tr></tbody></table></div></div>
      <div class="filterbar"><span class="chips">${STATUSES.map(([v, t]) => fb('status', v, t))}</span>
        <span class="chips">${fb('grade', '', '전 등급')}${cfg.policy.bands.map((b) => fb('grade', b.key, b.label))}${fb('grade', 'pending', '판정 대기')}</span><span class="note">${list.length}건</span></div>
      <div class="agrid">${list.length ? list.map(card) : h`<div class="card note">해당하는 조치 건이 없습니다.</div>`}</div>`);
  }

  on(page, 'click', '[data-f]', (b) => { const i = b.dataset.f.indexOf(':'); F[b.dataset.f.slice(0, i)] = b.dataset.f.slice(i + 1); load().catch((e) => toast(e.message)); });
  on(page, 'click', '.acard', (c) => openSubmissionModal(c.dataset.id, { onChange: () => load().catch(() => {}) }));
  page.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList?.contains('acard')) openSubmissionModal(e.target.dataset.id, { onChange: () => load().catch(() => {}) }); });

  try { await load(); } catch (e) { toast(e.message); }
  return () => { gone = true; };
}
