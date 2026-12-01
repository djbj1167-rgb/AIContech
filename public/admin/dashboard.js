// 현장 현황: 현장별 결함 수·조치 상태와 3D 교량·터널 모델의 결함 핀
import { get } from '/shared/api.js';
import { bindGallery, galleryHtml } from '/shared/components/gallery.js';
import { levelColor, levelName } from '/shared/config.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { ACTION_LABEL, analysisBadge, ddayInfo, fmtDateTime, gradeBadge, levelBadge, modelLabel, typeLabel } from '/shared/format.js';
import { flyParams } from '/shared/three/location-viewer.js';
import { animatePin, makePin } from '/shared/three/pins.js';
import { HOME, buildBridge, buildTunnel } from '/shared/three/scenes.js';
import { addLights, Viewer } from '/shared/three/viewer.js';
import { openSubmissionModal } from './submission-modal.js';

const FILTERS = [
  ['all', '전체', () => true],
  ['l12', '1·2단계', (p) => p.level && p.level <= 2],
  ['l3', '3단계', (p) => p.level === 3],
  ['l45', '4·5단계', (p) => p.level >= 4],
  ['none', '분류 전', (p) => !p.level],
];

export async function mount(root, ctx) {
  root.innerHTML = `<section class="view" id="twin">
    <aside class="side" id="twinSide"></aside>
    <div class="vwrap"><div class="viewer" id="v-twin"></div><div class="vtools" id="twinTools"><button class="btn" data-a="home">전체 보기</button></div><div class="vlegend" id="twinLegend"></div>
      <div class="vhint">드래그: 회전 · 휠/핀치: 확대 · Shift+드래그: 이동 · 핀 클릭: 해당 부재로 이동</div></div>
    <aside class="side right" id="twinDetail"></aside></section>`;

  const S = { data: null, siteId: ctx.siteId || '', filter: 'all', sel: null, detail: null, gone: false };
  const v = new Viewer($('#v-twin'), { bg: 0xe9eff7, minR: 3, maxR: 110, maxPh: 2.4 });
  addLights(v.scene);
  const models = { bridge: buildBridge(), tunnel: buildTunnel() };
  Object.values(models).forEach((m) => v.scene.add(m));
  let pins = new Map();
  const site = () => S.data.sites.find((x) => x.id === S.data.selectedSiteId);

  function rebuildPins() {
    pins.forEach((p) => p.parent?.remove(p));
    pins = new Map();
    v.pickables = [];
    const st = site();
    if (!st) return;
    const keep = FILTERS.find((f) => f[0] === S.filter)[2];
    for (const d of S.data.pins) {
      if (!keep(d)) continue;
      const p = makePin({ ...d, modelType: st.modelType });
      models[st.modelType].add(p);
      pins.set(d.id, p);
      v.pickables.push(p.userData.head);
    }
  }
  function showModel() {
    const st = site();
    models.bridge.visible = st?.modelType === 'bridge';
    models.tunnel.visible = st?.modelType === 'tunnel';
    if (st) { const hm = HOME[st.modelType]; v.view(hm[0], hm[1], hm[2], hm[3]); }
  }

  v.hooks.push((dt, t) => {
    const st = site();
    if (!st) return;
    pins.forEach((p, id) => animatePin(p, v.camera, t, { selected: S.sel === id, modelType: st.modelType }));
    const selPin = S.sel ? S.data.pins.find((p) => p.id === S.sel) : null;
    for (const m of models[st.modelType].userData.members) {
      const target = selPin ? (m.userData.member === selPin.element ? 1 : 0.14) : 1;
      m.material.opacity += (target - m.material.opacity) * Math.min(1, dt * 7);
      m.material.depthWrite = m.material.opacity > 0.9;
      m.material.emissive.setHex(selPin && m.userData.member === selPin.element ? 0x24385a : 0);
    }
  });
  v.onClick = (e) => { const o = v.pick(e); if (o) select(o.userData.id, true); };

  /* ---------- 데이터 ---------- */
  async function load() {
    S.data = await get(`/api/admin/dashboard${S.siteId ? `?siteId=${encodeURIComponent(S.siteId)}` : ''}`);
    if (S.gone) return;
    S.siteId = S.data.selectedSiteId || '';
    S.sel = S.data.pins.some((p) => p.id === S.sel) ? S.sel : null;
    rebuildPins();
    showModel();
    drawSide();
    drawDetail();
    drawLegend();
  }

  /* ---------- 그리기 ---------- */
  const levelStack = (lv, total) => h`<div class="stack">${[1, 2, 3, 4, 5, 'pending'].map((l) => (lv[l] ? h`<div style="width:${(lv[l] / total) * 100}%;background:${l === 'pending' ? '#94a3b8' : levelColor(l)};${l === 3 ? 'color:#1b1100' : ''}" title="${l === 'pending' ? '분류 전' : `${l}단계`}">${lv[l]}</div>` : ''))}</div>`;

  function drawSide() {
    const sites = S.data.sites;
    const st = site();
    const list = S.data.pins.filter(FILTERS.find((f) => f[0] === S.filter)[2]).slice().sort((a, b) => (b.level || 0) - (a.level || 0));
    render($('#twinSide'), h`
      <h2>현장별 결함 현황</h2>
      ${sites.length ? sites.map((x) => h`<div class="card sitecard ${x.id === st?.id ? 'on' : ''}" data-site="${x.id}" tabindex="0">
        <div style="display:flex;justify-content:space-between;gap:6px"><b>${x.name}</b><span class="pill">${modelLabel(x.modelType)}</span></div>
        ${x.total ? levelStack(x.levels, x.total) : h`<div class="note" style="margin:6px 0">접수된 결함이 없습니다.</div>`}
        <div class="chips" style="gap:4px"><span class="pill">결함 ${x.total}건</span><span class="pill">접수 ${x.actions.received}</span><span class="pill">조치중 ${x.actions.inProgress}</span><span class="pill">완료 ${x.actions.completed}</span>
          ${x.actions.overdue ? h`<span class="pill" style="background:#fee2e2;color:#991b1b">기한 초과 ${x.actions.overdue}</span>` : ''}
          ${x.stopped ? h`<span class="pill" style="background:#fee2e2;color:#991b1b">작업 중지 ${x.stopped}</span>` : ''}
          ${x.needsReview ? h`<span class="pill" style="background:#fef3c7;color:#92400e">검토 대기 ${x.needsReview}</span>` : ''}</div></div>`)
    : h`<div class="card note">접근 가능한 현장이 없습니다.</div>`}
      <div class="chips" style="margin:10px 0">${FILTERS.map(([k, label]) => h`<button class="btn ${S.filter === k ? 'on' : ''}" data-f="${k}">${label}</button>`)}</div>
      <h3>${st ? st.name : ''} 접수 목록 (${list.length}건)</h3>
      <table class="tbl"><thead><tr><th>번호</th><th>부재</th><th>단계</th><th>상태</th></tr></thead><tbody>
        ${list.map((p) => h`<tr class="row ${S.sel === p.id ? 'sel' : ''}" data-id="${p.id}"><td><b>${p.id}</b>${p.sample ? h`<br><span class="pill">샘플</span>` : ''}</td><td>${p.element}</td>
          <td>${p.level ? levelBadge(p.level) : analysisBadge(p.analysisStatus)}</td>
          <td>${p.stopped ? h`<span class="badge" style="background:#dc2626">중지</span> ` : ''}${p.actionStatus ? ACTION_LABEL[p.actionStatus] : ''}${p.overdue ? h` <span class="note" style="color:#dc2626">초과</span>` : ''}</td></tr>`)}</tbody></table>`);
  }

  function drawLegend() {
    render($('#twinLegend'), h`${[1, 2, 3, 4, 5].map((l) => h`<div><span class="dot" style="background:${levelColor(l)}"></span>${l}단계 ${levelName(l)}</div>`)}
      <div><span class="dot" style="background:#94a3b8"></span>분석 대기</div><div><span class="dot" style="background:#b45309"></span>분석 실패·정보 부족</div>`);
  }

  async function drawDetail() {
    const el = $('#twinDetail');
    if (!S.sel) {
      render(el, h`<h2>접수 상세</h2><div class="card note">3D 모델의 핀이나 왼쪽 표의 행을 선택하면 카메라가 해당 부재로 이동하고, 위치·사진·위험성 평가·조치 상태가 여기에 표시됩니다.</div>
        <h3>핀 색상</h3><div class="note">1~5단계는 확정된 단계(관리자 확인 전에는 AI 판정)를 뜻합니다. 회색은 분석 전, 주황 느낌표는 분석 실패 또는 정보 부족입니다. 붉게 깜박이는 핀은 작업 중지 건입니다.</div>`);
      return;
    }
    const id = S.sel;
    render(el, h`<h2>접수 상세</h2><div class="note">불러오는 중…</div>`);
    let s;
    try { ({ submission: s } = await get(`/api/admin/submissions/${encodeURIComponent(id)}`)); } catch (e) { toast(e.message); return; }
    if (S.gone || S.sel !== id) return;
    S.detail = s;
    const eff = s.effective;
    const a = s.action;
    const dd = ddayInfo(a);
    render(el, h`<h2>접수 상세</h2>
      <div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:16px">${s.id} · ${s.element}</b>${eff ? levelBadge(eff.level) : analysisBadge(s.analysisStatus)}</div>
      <div class="note" style="margin:4px 0 10px">${s.siteName} · ${modelLabel(s.modelType)}${s.locationDesc ? ` · ${s.locationDesc}` : ''}<br>좌표 (${s.pos.join(', ')}) · ${fmtDateTime(s.createdAt)} · 제출 ${s.submitterName}</div>
      ${s.stop ? h`<div class="banner">작업 중지 · ${s.stop.reason}<div class="note" style="color:#991b1b">${fmtDateTime(s.stop.at)} · ${s.stop.actorName}</div></div>` : ''}
      <div id="detPhotos">${galleryHtml(s.id, s.photos, s.sample, '현장 사진')}</div>
      <div class="card"><b>위험성 평가</b>
        ${eff ? h`<div class="kv" style="margin-top:6px"><b>${s.review ? '관리자 확정' : 'AI 판정(확정 대기)'}</b><span>${typeLabel(eff.type)} ${eff.level}단계</span>
          <b>위험성</b><span>${eff.likelihood} × ${eff.severity} = <b>${eff.score}점</b> ${gradeBadge(eff.grade)}</span></div>` : h`<div class="note" style="margin-top:6px">${s.analysisLabel}</div>`}</div>
      <div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>조치 현황 · ${ACTION_LABEL[a.status]}</b><span class="badge" style="background:${dd.color}">${dd.text}</span></div>
        <div class="note" style="margin-top:6px">기한 ${a.dueDate || '미정'} · 담당 ${a.assignee || '미지정'}</div></div>
      <div class="chips"><button class="btn pri" data-open="${s.id}">상세·검토·조치 열기</button><button class="btn" data-fly="1">3D에서 위치 보기</button></div>`);
    bindGallery(el);
  }

  function select(id, fly) {
    S.sel = id;
    if (fly) {
      const d = S.data.pins.find((p) => p.id === id);
      if (d) v.view(...flyParams({ ...d, modelType: site().modelType }));
    }
    drawSide();
    drawDetail();
  }

  on($('#twinSide'), 'click', '[data-site]', (c) => { S.siteId = c.dataset.site; S.sel = null; load().catch((e) => toast(e.message)); });
  on($('#twinSide'), 'click', '[data-f]', (b) => { S.filter = b.dataset.f; rebuildPins(); drawSide(); });
  on($('#twinSide'), 'click', 'tr.row', (r) => select(r.dataset.id, true));
  on($('#twinTools'), 'click', 'button', () => { S.sel = null; const hm = HOME[site().modelType]; v.view(hm[0], hm[1], hm[2], hm[3]); drawSide(); drawDetail(); });
  on($('#twinDetail'), 'click', 'button', (b) => {
    if (b.dataset.open) openSubmissionModal(b.dataset.open, { onChange: () => load().catch(() => {}) });
    else if (b.dataset.fly) select(S.sel, true);
  });

  try { await load(); } catch (e) { toast(e.message); }
  return () => { S.gone = true; v.dispose(); };
}
