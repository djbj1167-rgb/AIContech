// 내 접수: 본인이 제출한 건의 분석 결과, 작업 중지, 조치 진행 상태를 확인한다.
import { get } from '/shared/api.js';
import { bindGallery, galleryHtml } from '/shared/components/gallery.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { ACTION_LABEL, analysisBadge, ddayInfo, fmtDateTime, gradeBadge, levelBadge, modelLabel, testBadge, typeLabel } from '/shared/format.js';
import { createLocationViewer } from '/shared/three/location-viewer.js';

const EVENT_LABEL = {
  submitted: '접수',
  analysis_done: 'AI 분석 완료',
  analysis_failed: 'AI 분석 실패',
  analysis_insufficient: '추가 정보 필요 판정',
  reviewed: '관리자 확인',
  work_stopped: '작업 중지',
  action_started: '조치 시작',
  action_completed: '조치 완료',
};

export async function mount(root, ctx) {
  root.innerHTML = '<div class="page" id="mine"></div>';
  const page = $('#mine');
  let timer = null;
  let viewer = null;
  let gone = false;

  const stopTimer = () => { clearTimeout(timer); timer = null; };

  async function list() {
    const { submissions } = await get('/api/field/submissions');
    if (gone) return;
    render(page, h`
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap"><h2 style="margin:0;font-size:18px;color:var(--tx)">내 접수</h2>
        <span class="note">제출한 사진의 AI 분석 결과와 작업 중지, 조치 진행 상태를 확인합니다.</span><span style="flex:1"></span>
        <button class="btn pri" data-go="report">+ 현장 사진 제출</button></div>
      ${submissions.length ? h`<table class="rtable"><thead><tr><th>접수번호</th><th>현장 · 부재</th><th>접수 시각</th><th>AI 분석</th><th>판정</th><th>작업 중지</th><th>조치</th></tr></thead><tbody>
        ${submissions.map((s) => h`<tr class="row" data-id="${s.id}" style="cursor:pointer"><td><b>${s.id}</b>${s.sample ? h` <span class="pill">샘플</span>` : ''}</td>
          <td>${s.siteName}<br><span class="note">${modelLabel(s.modelType)} · ${s.element}</span></td><td>${fmtDateTime(s.createdAt)}</td>
          <td>${analysisBadge(s.analysisStatus)}</td>
          <td>${s.effective ? h`${typeLabel(s.effective.type)} ${levelBadge(s.effective.level)}${s.reviewed ? '' : h`<br><span class="note">관리자 확인 전</span>`}` : h`<span class="note">대기</span>`}</td>
          <td>${s.stopped ? h`<span class="badge" style="background:#dc2626">작업 중지</span>` : '-'}</td>
          <td>${s.action ? ACTION_LABEL[s.action.status] + (s.action.overdue ? ' · 기한 초과' : '') : '-'}</td></tr>`)}</tbody></table>`
    : h`<div class="card note">제출한 접수가 없습니다. [현장 제출]에서 사진과 위치를 올려 보세요.</div>`}`);
  }

  function steps(s) {
    const a = s.analysis;
    const res = a.result;
    let analysisBody = h`<span class="note">${a.status === 'running' ? 'AI가 사진을 분석하고 있습니다. 잠시 후 자동으로 갱신됩니다.' : 'AI 분석 순서를 기다리고 있습니다.'}</span>`;
    if (a.status === 'done' && res) {
      analysisBody = h`<div class="kv"><b>결함 종류</b><span>${typeLabel(res.defectType)} ${levelBadge(res.level)}</span>
        <b>위험성</b><span>가능성 ${res.likelihood} × 중대성 ${res.severity} = <b>${res.score}점</b> ${gradeBadge(res.grade)} ${testBadge(res.isTest)}</span>
        <b>AI 근거</b><span>${res.rationale}</span></div>
        <div class="note" style="margin-top:6px">AI 분석은 참고용입니다. 최종 판정은 관리자가 확인합니다.</div>`;
    } else if (a.status === 'failed') {
      analysisBody = h`<div class="banner" style="margin:0">분석에 실패했습니다. 접수와 사진은 안전하게 보관되어 있으며 관리자가 다시 분석합니다.</div>`;
    } else if (a.status === 'insufficient') {
      analysisBody = h`<div class="banner" style="margin:0;background:#fffbeb;border-color:#fde68a;color:#92400e">사진만으로는 판단하기 어렵습니다. 추가 정보가 필요합니다.
        ${a.evidenceGaps.length ? h`<ul style="margin:6px 0 0 18px;padding:0">${a.evidenceGaps.map((g) => h`<li>${g}</li>`)}</ul>` : ''}
        <div style="margin-top:6px">필요한 사진을 찍어 새로 제출하거나 관리자에게 알려 주세요.</div></div>`;
    }
    const act = s.action;
    const dd = act ? ddayInfo(act) : null;
    return h`
      <div class="card"><b>1. 접수</b> <span class="badge" style="background:#16a34a">완료</span><div class="note">${fmtDateTime(s.createdAt)} · 사진 ${s.photos.length}장</div></div>
      <div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>2. AI 분석</b>${analysisBadge(a.status)}</div><div style="margin-top:8px">${analysisBody}</div></div>
      <div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>3. 관리자 확인</b>
        <span class="badge" style="background:${s.reviewed ? '#16a34a' : '#64748b'}">${s.reviewed ? '확정' : '대기'}</span></div>
        ${s.reviewed && s.effective ? h`<div class="kv" style="margin-top:8px"><b>최종 판정</b><span>${typeLabel(s.effective.type)} ${levelBadge(s.effective.level)} · ${s.effective.score}점 ${gradeBadge(s.effective.grade)}</span></div>`
    : h`<div class="note" style="margin-top:6px">관리자가 확인하면 최종 판정이 표시됩니다.</div>`}</div>
      <div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>4. 조치</b>${act ? h`<span class="badge" style="background:${dd.color}">${ACTION_LABEL[act.status]}${dd.text ? ` · ${dd.text}` : ''}</span>` : ''}</div>
        ${act ? h`<div class="note" style="margin-top:6px">조치 기한 ${act.dueDate || '관리자가 정하는 중'}${act.completedAt ? ` · 완료 ${fmtDateTime(act.completedAt)}` : ''}</div>` : ''}</div>`;
  }

  async function detail(id, first) {
    let s;
    try { ({ submission: s } = await get(`/api/field/submissions/${encodeURIComponent(id)}`)); } catch (e) { toast(e.message); return ctx.navigate('mine'); }
    if (gone) return;
    const pending = s.analysis.status === 'pending' || s.analysis.status === 'running';

    if (first) {
      render(page, h`
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap"><button class="btn" data-go="mine">← 목록</button>
          <h2 style="margin:0;font-size:18px;color:var(--tx)">${s.id} · ${s.element}</h2><span class="note">${s.siteName} · ${modelLabel(s.modelType)}${s.locationDesc ? ` · ${s.locationDesc}` : ''}</span></div>
        <div id="stopBox"></div>
        <div class="cols2"><div><div id="photos"></div><h3>3D 위치</h3><div id="locBox" class="locview"></div></div><div id="right"></div></div>`);
      render($('#photos'), galleryHtml(s.id, s.photos, s.sample, '제출한 사진'));
      bindGallery(page);
      viewer = createLocationViewer($('#locBox'), { id: s.id, modelType: s.modelType, element: s.element, pos: s.pos, dir: s.dir, level: s.effective?.level ?? null, analysisStatus: s.analysisStatus, stopped: Boolean(s.stop) });
    }
    render($('#stopBox'), s.stop ? h`<div class="banner" style="font-size:15px">작업 중지: ${s.stop.reason}<div class="note" style="color:#991b1b;margin-top:4px">${fmtDateTime(s.stop.at)} 관리자가 작업 중지를 확정했습니다. 해당 구역 작업을 중단하고 관리자의 안내를 따르세요.</div></div>` : '');
    render($('#right'), h`${steps(s)}<h3>처리 이력</h3><div class="log">${s.timeline.slice().reverse().map((t) => h`${fmtDateTime(t.at)} · ${EVENT_LABEL[t.event] || t.event}<br>`)}</div>`);

    stopTimer();
    if (pending) timer = setTimeout(() => detail(id, false), 2500);
  }

  on(page, 'click', '[data-go]', (b) => ctx.navigate(b.dataset.go));
  on(page, 'click', 'tr[data-id]', (tr) => ctx.navigate(`mine/${tr.dataset.id}`));

  const [id] = ctx.params;
  if (id) await detail(id, true); else await list();
  return () => { gone = true; stopTimer(); viewer?.dispose(); };
}
