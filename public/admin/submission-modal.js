// 접수 상세 모달: 사진, 3D 위치, AI 결과, 관리자 판정, 작업 중지, 조치 관리, 이력을 한 화면에서 처리한다.
// AI 판정 검토·조치 관리·대시보드가 모두 이 모달을 연다. 모든 규칙은 서버가 다시 검증한다.
import { ApiError, get, patch, post } from '/shared/api.js';
import { bindGallery, galleryHtml } from '/shared/components/gallery.js';
import { closeModal, openModal } from '/shared/components/modal.js';
import { createPhotoPicker } from '/shared/components/photo-input.js';
import { matrixHtml } from '/shared/components/risk-matrix.js';
import { cfg } from '/shared/config.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { ACTION_LABEL, analysisBadge, ddayInfo, fmtDateTime, gradeBadge, levelBadge, modelLabel, testBadge, typeLabel } from '/shared/format.js';
import { createLocationViewer } from '/shared/three/location-viewer.js';

const EVENT_LABEL = {
  submitted: '현장 접수', analysis_started: 'AI 분석 시작', analysis_done: 'AI 분석 완료', analysis_failed: 'AI 분석 실패',
  analysis_insufficient: '추가 정보 필요 판정', reanalysis_requested: '재분석 요청', reviewed: '관리자 판정', due_suggested: '조치 기한 제안',
  work_stopped: '작업 중지', action_updated: '조치 정보 수정', action_started: '조치 시작', action_completed: '조치 완료',
};
const FIELD_LABEL = { assignee: '담당자', plan: '조치 계획', due_date: '기한' };

function histText(e) {
  const d = e.detail || {};
  switch (e.event) {
    case 'reviewed': return `${typeLabel(d.type)} ${d.level}단계 · ${d.score}점${d.corrected ? ' · AI 판정 수정' : ' · AI 판정 확인'}`;
    case 'due_suggested': return `기한 ${d.dueDate} (확정 점수 ${d.score}점, 정책 ${d.policyVersion})`;
    case 'work_stopped': return `사유: ${d.reason}`;
    case 'analysis_done': return d.score ? `시도 ${d.attempt} · 위험성 ${d.score}점` : '';
    case 'analysis_failed': return d.error ? `시도 ${d.attempt} · ${d.error}` : '';
    case 'action_updated': return Object.entries(d).map(([k, v]) => `${FIELD_LABEL[k] || k}: ${v.from || '없음'} → ${v.to || '없음'}`).join(' / ');
    case 'action_completed': return `조치 후 사진 ${d.photos ?? 0}장`;
    default: return '';
  }
}

const bandFor = (score) => [...cfg.policy.bands].sort((a, b) => b.min - a.min).find((b) => score >= b.min);

/**
 * @param {string} id 접수 번호
 * @param {{ onChange?: () => void }} [opts] 값이 바뀌어 목록을 새로 그려야 할 때 호출된다.
 */
export async function openSubmissionModal(id, opts = {}) {
  let s;
  try { ({ submission: s } = await get(`/api/admin/submissions/${encodeURIComponent(id)}`)); } catch (e) { toast(e.message); return; }

  let viewer = null;
  let timer = null;
  let picker = null;
  let closed = false;
  let changed = false;
  const dispose = () => { closed = true; clearTimeout(timer); viewer?.dispose(); viewer = null; if (changed) opts.onChange?.(); };

  const modal = openModal(h`<div class="mbox"><div class="mh"><div id="smTitle"></div><button class="btn" id="smClose">닫기</button></div>
    <div class="mb"><div id="smLeft"></div><div id="smRight"></div></div></div>`, { onClose: dispose });
  $('#smClose', modal).onclick = closeModal;

  const left = $('#smLeft', modal);
  const right = $('#smRight', modal);
  render(left, h`<div id="smPhotos"></div><h3>3D 위치</h3><div id="smLoc" class="locview"></div><div id="smAfter"></div>`);
  bindGallery(left);

  function drawTitle() {
    render($('#smTitle', modal), h`<b style="font-size:16px">${s.id} · ${s.element}</b>
      <span class="note" style="margin-left:8px">${s.siteName} · ${modelLabel(s.modelType)} · 제출 ${s.submitterName} · ${fmtDateTime(s.createdAt)}${s.sample ? ' · 샘플' : ''}</span>`);
  }

  function drawLeft() {
    render($('#smPhotos', modal), h`<b>조치 전 사진</b><div style="margin-top:6px">${galleryHtml(s.id, s.photos, s.sample, '현장 사진')}</div>${s.locationDesc ? h`<div class="note">위치 설명: ${s.locationDesc}</div>` : ''}${s.note ? h`<div class="note">작업자 메모: ${s.note}</div>` : ''}`);
    render($('#smAfter', modal), s.afterPhotos.length || s.action?.status === 'completed' ? h`<h3>조치 후 사진</h3>${s.afterPhotos.length ? galleryHtml(`${s.id}-after`, s.afterPhotos, null, '조치 후 사진') : h`<div class="note">등록된 조치 후 사진이 없습니다. (샘플 데이터)</div>`}` : '');
    if (!viewer) {
      viewer = createLocationViewer($('#smLoc', modal), { id: s.id, modelType: s.modelType, element: s.element, pos: s.pos, dir: s.dir, level: s.effective?.level ?? null, analysisStatus: s.analysisStatus, stopped: Boolean(s.stop) });
    }
  }

  /* ---------- 오른쪽 패널 ---------- */
  const aiCard = () => {
    const ai = s.ai;
    const last = s.attempts[0];
    let body;
    if (ai) {
      body = h`<div class="kv"><b>결함 종류</b><span>${typeLabel(ai.defectType)} ${levelBadge(ai.level)}</span>
        <b>위험성</b><span>가능성 ${ai.likelihood} × 중대성 ${ai.severity} = <b>${ai.score}점</b> ${gradeBadge(ai.grade)}</span>
        <b>근거</b><span>${ai.rationale}</span><b>불확실성</b><span>${ai.uncertainty || '-'}</span></div>`;
    } else if (s.analysisStatus === 'insufficient' && last) {
      body = h`<div class="note">증거 부족: ${last.rationale || '사진만으로 판단할 수 없습니다.'}${last.evidenceGaps?.length ? h`<ul style="margin:4px 0 0 18px;padding:0">${last.evidenceGaps.map((g) => h`<li>${g}</li>`)}</ul>` : ''}</div>`;
    } else if (s.analysisStatus === 'failed' && last) {
      body = h`<div class="banner" style="margin:0">분석 실패: ${last.errorMessage || last.errorCode || '원인을 알 수 없습니다.'}</div>`;
    } else {
      body = h`<div class="note">AI 분석이 진행 중이거나 대기 중입니다. 자동으로 갱신됩니다.</div>`;
    }
    const busy = s.analysisStatus === 'pending' || s.analysisStatus === 'running';
    return h`<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>AI 분석 결과</b><span>${analysisBadge(s.analysisStatus)} ${testBadge(ai?.isTest ?? last?.isTest)}</span></div>
      <div style="margin-top:8px">${body}</div>
      <div class="note" style="margin-top:6px">${ai ? `${ai.provider} / ${ai.model} · 프롬프트 ${ai.promptVersion} · 정책 ${ai.policyVersion} · 시도 ${ai.attempt}` : ''}</div>
      <div class="chips" style="margin-top:8px">${s.sample ? '' : h`<button class="btn" data-reanalyze="1" ${busy ? 'disabled' : ''}>${ai ? '다시 분석' : '재분석'}</button>`}</div>
      ${s.attempts.length ? h`<details style="margin-top:8px"><summary class="note" style="cursor:pointer">AI 원본 출력과 분석 시도 ${s.attempts.length}건</summary>
        ${s.attempts.map((a) => h`<div class="rbox note" style="margin-top:6px"><b>시도 ${a.attempt}</b> · ${analysisBadge(a.status)} · ${fmtDateTime(a.createdAt)} ${testBadge(a.isTest)}
          <pre class="orig">${a.original ? JSON.stringify(a.original, null, 2) : (a.errorMessage || '출력 없음')}</pre></div>`)}</details>` : ''}</div>`;
  };

  const reviewCard = () => {
    const base = s.review || (s.ai && { type: s.ai.defectType, level: s.ai.level, likelihood: s.ai.likelihood, severity: s.ai.severity }) || { type: 'crack', level: 3, likelihood: 3, severity: 3 };
    const sel = (name, from, to, cur, label) => h`<select name="${name}" aria-label="${label}">${Array.from({ length: to - from + 1 }, (_, i) => from + i).map((n) => h`<option value="${n}" ${n === cur ? 'selected' : ''}>${n}</option>`)}</select>`;
    const score = base.likelihood * base.severity;
    const band = bandFor(score);
    return h`<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>관리자 판정</b>
        ${s.review ? h`<span class="badge" style="background:#16a34a">${s.review.corrected ? 'AI 판정 수정' : 'AI 판정 확인'}</span>` : h`<span class="badge" style="background:#64748b">확정 대기</span>`}</div>
      <form id="reviewForm" style="margin-top:8px">
        <div class="formgrid"><label class="f">결함 종류<select name="type">${Object.entries(cfg.types).map(([k, v]) => h`<option value="${k}" ${k === base.type ? 'selected' : ''}>${v}</option>`)}</select></label>
          <label class="f">단계${sel('level', 1, 5, base.level, '단계')}</label>
          <label class="f">가능성${sel('likelihood', 1, cfg.policy.scaleMax, base.likelihood, '가능성')}</label>
          <label class="f">중대성${sel('severity', 1, cfg.policy.scaleMax, base.severity, '중대성')}</label></div>
        <div class="note" id="scorePreview" style="margin:6px 0">위험성 <b>${score}점</b> <span class="badge" style="background:${band.color}">${band.label}</span> · 기한 제안 ${band.text}</div>
        <label class="f">${s.ai ? 'AI 판정과 다르면 수정 사유(필수)' : '판정 근거(필수)'}</label>
        <textarea name="reason" maxlength="1000" placeholder="예: 현장 재확인 결과 균열폭 0.4mm로 3단계 유지">${s.review?.reason || ''}</textarea>
        <div class="chips" style="margin-top:8px"><button class="btn pri" type="submit">${s.review ? '판정 다시 저장' : '판정 확정'}</button></div></form>
      <div class="note" style="margin-top:6px">AI 원본은 그대로 보존되고, 최종 값과 사유는 별도 이력으로 저장됩니다.</div>
      ${s.reviews.length ? h`<details style="margin-top:6px"><summary class="note" style="cursor:pointer">판정 이력 ${s.reviews.length}건</summary>
        ${s.reviews.map((r) => h`<div class="rbox note" style="margin-top:6px">${fmtDateTime(r.createdAt)} · ${r.reviewerName} · ${typeLabel(r.type)} ${r.level}단계 · ${r.likelihood}×${r.severity}=${r.score}점 ${r.corrected ? '(수정)' : '(확인)'}${r.reason ? h`<br>${r.reason}` : ''}</div>`)}</details>` : ''}</div>`;
  };

  const stopCard = () => {
    if (s.stop) {
      return h`<div class="card" style="border-color:#dc2626;background:#fef2f2"><b style="color:#991b1b">작업 중지 확정됨</b>
        <div class="kv" style="margin-top:8px"><b>사유</b><span>${s.stop.reason}</span><b>확정자</b><span>${s.stop.actorName}</span><b>시각</b><span>${fmtDateTime(s.stop.at)}</span><b>당시 AI 점수</b><span>${s.stop.score}점</span></div>
        <div class="note" style="margin-top:6px">제출자 화면에도 표시됩니다. 작업 재개 절차는 승인 전이라 이 시스템에서 다루지 않습니다.</div></div>`;
    }
    const el = s.stopEligibility;
    return h`<div class="card"><b>작업 중지</b>
      <div class="note" style="margin:6px 0">AI 위험성 점수가 ${cfg.policy.stopWorkMinScore}점 이상일 때만 확정할 수 있습니다.${el.allowed ? '' : h` <b style="color:#b45309">${el.message}</b>`}</div>
      <div class="chips"><button class="btn warn" data-stop-open="1" ${el.allowed ? '' : 'disabled'}>작업 중지</button></div>
      <div id="stopConfirm" hidden><label class="f">작업 중지 사유(필수)</label><textarea id="stopReason" maxlength="500" placeholder="예: 하부 철근 단면 감소 확인, 접근 통제 필요"></textarea>
        <div class="note" style="margin:4px 0">확정하면 되돌릴 수 없고 제출자에게도 표시됩니다.</div>
        <div class="chips"><button class="btn pri" style="background:#dc2626;border-color:#dc2626" data-stop-confirm="1">작업 중지 확정</button><button class="btn" data-stop-cancel="1">취소</button></div></div></div>`;
  };

  const actionCard = () => {
    const a = s.action;
    const dd = ddayInfo(a);
    const done = a.status === 'completed';
    const score = s.effective?.score;
    return h`<div class="card" style="${dd.late ? 'border-color:#dc2626' : ''}"><div style="display:flex;justify-content:space-between;align-items:center"><b>조치 관리 · ${ACTION_LABEL[a.status]}</b>
        <span class="badge" style="background:${dd.color}">${dd.text}</span></div>
      <form id="actionForm" style="margin-top:8px">
        <label class="f">담당자</label><input type="text" name="assignee" maxlength="60" value="${a.assignee}" ${done ? 'disabled' : ''} placeholder="담당자 이름">
        <label class="f">조치 계획</label><textarea name="plan" maxlength="2000" ${done ? 'disabled' : ''} placeholder="예: 균열 게이지 부착 후 1주 간격 계측, 보수 업체 연락">${a.plan}</textarea>
        <label class="f">조치 기한 ${s.suggestedDueDate && !done ? h`<span class="note">(정책 제안 ${s.suggestedDueDate})</span>` : ''}</label>
        <input type="date" name="dueDate" value="${a.dueDate || ''}" ${done ? 'disabled' : ''}>
        ${done ? '' : h`<div class="chips" style="margin-top:8px"><button class="btn" type="submit">담당자·계획·기한 저장</button>${a.status === 'received' ? h`<button class="btn" type="button" data-start="1">조치 시작</button>` : ''}</div>`}</form>
      ${score ? h`<div style="margin-top:10px">${matrixHtml(null, { likelihood: s.effective.likelihood, severity: s.effective.severity }, true)}</div>` : ''}
      ${done ? h`<div class="note" style="margin-top:8px">완료 ${fmtDateTime(a.completedAt)}${a.completedLate ? ' (기한 초과)' : ''}${a.completionNote ? h` · ${a.completionNote}` : ''}</div>` : h`
        <h3>조치 완료 등록</h3>
        <label class="f">조치 결과 메모</label><textarea id="doneNote" maxlength="1000" placeholder="예: 균열 주입 보수 완료, 게이지 부착"></textarea>
        <label class="f">조치 후 사진 (1장 이상 필요)</label><div id="afterPicker"></div>
        <div class="chips" style="margin-top:8px"><button class="btn pri" data-complete="1">조치 완료 등록</button></div>`}</div>`;
  };

  function drawRight() {
    render(right, h`${aiCard()}${reviewCard()}${stopCard()}${actionCard()}
      <h3>처리 이력</h3><div class="log" style="max-height:200px">${s.history.slice().reverse().map((e) => h`${fmtDateTime(e.at)} · <b>${EVENT_LABEL[e.event] || e.event}</b>${e.actorName ? ` (${e.actorName})` : ''}${histText(e) ? h` · ${histText(e)}` : ''}<br>`)}</div>`);
    const pickerBox = $('#afterPicker', right);
    picker = pickerBox ? createPhotoPicker(pickerBox, { max: cfg.limits.afterPhotos }) : null;
  }

  function refresh(next, msg) {
    s = next;
    changed = true;
    drawTitle();
    drawLeft();
    drawRight();
    if (msg) toast(msg);
    schedulePoll();
  }

  function schedulePoll() {
    clearTimeout(timer);
    if (closed) return;
    if (s.analysisStatus === 'pending' || s.analysisStatus === 'running') {
      timer = setTimeout(async () => {
        if (closed) return;
        try {
          const { submission } = await get(`/api/admin/submissions/${encodeURIComponent(s.id)}`);
          if (closed) return;
          const wasBusy = s.analysisStatus === 'pending' || s.analysisStatus === 'running';
          s = submission;
          if (wasBusy && s.analysisStatus !== 'pending' && s.analysisStatus !== 'running') { changed = true; drawLeft(); drawRight(); } else schedulePoll();
        } catch { schedulePoll(); }
      }, 2500);
    }
  }

  const run = async (fn, okMsg) => {
    try { refresh(await fn(), okMsg); } catch (e) { toast(e instanceof ApiError ? e.message : '요청에 실패했습니다'); }
  };
  const url = (p) => `/api/admin/submissions/${encodeURIComponent(s.id)}${p}`;
  const actionUrl = (p = '') => `/api/admin/actions/${encodeURIComponent(s.id)}${p}`;

  right.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const fd = Object.fromEntries(new FormData(f));
    if (f.id === 'reviewForm') {
      run(async () => (await post(url('/review'), {
        type: fd.type, level: Number(fd.level), likelihood: Number(fd.likelihood), severity: Number(fd.severity), reason: fd.reason,
      })).submission, '판정을 저장했습니다');
    } else if (f.id === 'actionForm') {
      run(async () => (await patch(actionUrl(), { assignee: fd.assignee, plan: fd.plan, dueDate: fd.dueDate || null })).submission, '조치 정보를 저장했습니다');
    }
  });
  right.addEventListener('change', (e) => {
    const f = e.target.closest('#reviewForm');
    if (!f) return;
    const fd = Object.fromEntries(new FormData(f));
    const score = Number(fd.likelihood) * Number(fd.severity);
    const b = bandFor(score);
    render($('#scorePreview', right), h`위험성 <b>${score}점</b> <span class="badge" style="background:${b.color}">${b.label}</span> · 기한 제안 ${b.text}`);
  });
  on(right, 'click', 'button', (b) => {
    if (b.dataset.reanalyze) run(async () => (await post(url('/reanalyze'))).submission, 'AI 분석을 다시 요청했습니다');
    else if (b.dataset.stopOpen) { $('#stopConfirm', right).hidden = false; $('#stopReason', right).focus(); }
    else if (b.dataset.stopCancel) $('#stopConfirm', right).hidden = true;
    else if (b.dataset.stopConfirm) {
      const reason = $('#stopReason', right).value.trim();
      if (!reason) return toast('작업 중지 사유를 입력하세요');
      run(async () => (await post(url('/stop-work'), { confirm: true, reason })).submission, '작업 중지를 확정했습니다');
    } else if (b.dataset.start) run(async () => (await post(actionUrl('/start'))).submission, '조치를 시작했습니다');
    else if (b.dataset.complete) {
      const photos = picker?.photos() ?? [];
      if (!photos.length) return toast('조치 후 사진을 1장 이상 등록하세요');
      run(async () => (await post(actionUrl('/complete'), { note: $('#doneNote', right).value, photos })).submission, '조치 완료로 등록했습니다');
    }
  });

  drawTitle();
  drawLeft();
  drawRight();
  schedulePoll();
}
