// 현장 제출: 사진 첨부 + 3D 모델에서 위치 선택. 결함 분류와 위험성 평가는 AI가, 담당자·계획·기한은 관리자가 정한다.
import { ApiError, get, post } from '/shared/api.js';
import { createPhotoPicker } from '/shared/components/photo-input.js';
import { cfg } from '/shared/config.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { animatePin, makePin } from '/shared/three/pins.js';
import { HOME, buildBridge, buildTunnel } from '/shared/three/scenes.js';
import { addLights, Viewer } from '/shared/three/viewer.js';

const newRequestId = () => `req-${crypto.randomUUID()}`;

export async function mount(root, ctx) {
  if (!cfg.sites.length) {
    root.innerHTML = '<div class="page"><div class="banner">배정된 현장이 없습니다. 관리자에게 문의하세요.</div></div>';
    return null;
  }
  const S = {
    siteId: cfg.sites.some((s) => s.id === ctx.siteId) ? ctx.siteId : cfg.sites[0].id,
    pos: null, dir: null, element: null, loc: '', note: '', requestId: newRequestId(), busy: false,
  };
  const site = () => cfg.sites.find((s) => s.id === S.siteId);

  root.innerHTML = `<section class="view" id="field">
    <aside class="side" id="fieldForm"></aside>
    <div class="vwrap"><div class="viewer" id="v-field"></div><div class="vtools" id="fieldTools"><button class="btn" id="upHome">전체 보기</button></div>
      <div class="vhint">3D 모델에서 결함 위치를 클릭하세요 · 드래그: 회전 · 휠: 확대 · Shift+드래그: 이동</div></div></section>`;

  /* ---------- 3D ---------- */
  const v = new Viewer($('#v-field'), { bg: 0xe9eff7, minR: 3, maxR: 110, maxPh: 2.4 });
  addLights(v.scene);
  const models = { bridge: buildBridge(), tunnel: buildTunnel() };
  Object.values(models).forEach((m) => v.scene.add(m));
  let tmpPin = null;
  let ownPins = [];

  const showModel = () => {
    const type = site().modelType;
    models.bridge.visible = type === 'bridge';
    models.tunnel.visible = type === 'tunnel';
    const h0 = HOME[type];
    v.view(h0[0], h0[1], h0[2], h0[3], true);
  };
  const clearPins = () => {
    if (tmpPin) { tmpPin.parent?.remove(tmpPin); tmpPin = null; }
    ownPins.forEach((p) => p.parent?.remove(p));
    ownPins = [];
  };
  const setTmpPin = () => {
    if (tmpPin) { tmpPin.parent?.remove(tmpPin); tmpPin = null; }
    if (!S.pos) return;
    tmpPin = makePin({ id: 'tmp', modelType: site().modelType, pos: S.pos, dir: S.dir, level: null, analysisStatus: 'pending' });
    models[site().modelType].add(tmpPin);
  };
  async function loadOwnPins() {
    try {
      const { submissions } = await get('/api/field/submissions');
      ownPins.forEach((p) => p.parent?.remove(p));
      ownPins = submissions.filter((s) => s.siteId === S.siteId).map((s) => {
        const p = makePin({ id: s.id, modelType: s.modelType, pos: s.pos, dir: s.dir, level: s.effective?.level ?? null, analysisStatus: s.analysisStatus, stopped: s.stopped });
        models[s.modelType].add(p);
        return p;
      });
    } catch { /* 기존 핀을 못 불러와도 제출은 가능하다 */ }
  }
  v.hooks.push((dt, t) => {
    const type = site().modelType;
    if (tmpPin) animatePin(tmpPin, v.camera, t, { selected: true, modelType: type });
    ownPins.forEach((p) => animatePin(p, v.camera, t, { selected: false, modelType: type }));
  });
  v.onClick = (e) => {
    const members = models[site().modelType].userData.members;
    const r = v.pickHit(e, members);
    if (!r) return;
    const n = r.hit.face.normal.clone().transformDirection(r.hit.object.matrixWorld);
    if (n.dot(r.ray) > 0) n.negate();
    S.pos = r.hit.point.toArray().map((x) => +x.toFixed(2));
    S.dir = n.toArray().map((x) => +x.toFixed(3));
    S.element = r.hit.object.userData.member;
    setTmpPin();
    drawLoc();
  };
  $('#upHome').onclick = () => { const h0 = HOME[site().modelType]; v.view(h0[0], h0[1], h0[2], h0[3]); };

  /* ---------- 폼 ---------- */
  render($('#fieldForm'), h`
    <h2>현장 사진 제출</h2>
    <div class="step"><b>1. 현장 사진</b><div id="photoBox"></div></div>
    <div class="step"><b>2. 결함 위치 (3D 모델에서 클릭)</b>
      ${cfg.sites.length > 1 ? h`<label class="f" for="fSite">현장</label><select id="fSite">${cfg.sites.map((s) => h`<option value="${s.id}" ${s.id === S.siteId ? 'selected' : ''}>${s.name} (${s.modelLabel})</option>`)}</select>`
    : h`<div class="note">${site().name} · ${site().modelLabel} 모델</div>`}
      <div class="note" id="locInfo" style="margin:8px 0 4px"></div>
      <label class="f" for="fLoc">위치 설명 (선택)</label><input type="text" id="fLoc" maxlength="200" placeholder="예: P2 교각 북측 하부, 터널 STA 22 좌측 벽체"></div>
    <div class="step"><b>3. 메모 (선택)</b>
      <textarea id="fNote" maxlength="1000" placeholder="눈에 띄는 상태를 적어 주세요. 결함 종류와 위험성은 제출 후 AI가 분석하고 관리자가 확인합니다."></textarea></div>
    <button class="btn pri big" id="btnSubmit">제출하고 AI 분석 요청</button>
    <p class="note">제출하면 사진과 위치가 저장되고 AI가 결함 종류와 위험성을 분석합니다. 조치 담당자·계획·기한은 관리자가 정합니다. 분석 결과는 [내 접수]에서 확인하세요.</p>`);

  const picker = createPhotoPicker($('#photoBox'), { max: cfg.limits.submissionPhotos });
  function drawLoc() {
    render($('#locInfo'), S.pos
      ? h`선택된 부재: <b>${S.element}</b> <span class="pill">(${S.pos.join(', ')})</span>`
      : h`<b style="color:#b45309">오른쪽 3D 모델에서 결함이 있는 부재 표면을 클릭하세요.</b>`);
  }
  drawLoc();
  showModel();
  loadOwnPins();

  $('#fieldForm').addEventListener('change', (e) => {
    if (e.target.id === 'fSite') {
      S.siteId = e.target.value;
      S.pos = S.dir = S.element = null;
      clearPins();
      showModel();
      drawLoc();
      loadOwnPins();
    }
  });
  $('#fieldForm').addEventListener('input', (e) => {
    if (e.target.id === 'fLoc') S.loc = e.target.value;
    if (e.target.id === 'fNote') S.note = e.target.value;
  });

  on($('#fieldForm'), 'click', '#btnSubmit', async (btn) => {
    if (S.busy) return;
    const photos = picker.photos();
    if (!photos.length) return toast('현장 사진을 1장 이상 추가하세요');
    if (!S.pos) return toast('3D 모델에서 결함 위치를 클릭하세요');
    S.busy = true;
    btn.disabled = true;
    btn.textContent = '제출 중…';
    try {
      // 같은 요청 ID로 다시 보내도 접수가 중복되지 않는다. 네트워크 오류 뒤 재시도해도 안전하다.
      const r = await post('/api/field/submissions', {
        siteId: S.siteId, clientRequestId: S.requestId, photos, element: S.element, pos: S.pos, dir: S.dir, locationDesc: S.loc, note: S.note,
      });
      toast(`${r.submission.id} 접수 완료 · AI 분석을 시작했습니다`);
      ctx.navigate(`mine/${r.submission.id}`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : '제출에 실패했습니다');
      btn.disabled = false;
      btn.textContent = '제출하고 AI 분석 요청';
      S.busy = false;
    }
  });

  return () => { clearPins(); v.dispose(); };
}
