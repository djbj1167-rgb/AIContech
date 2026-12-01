// 추가 위험 요인: 지시, 조치, 수신자, 사진(지시/조치 구분), AI 검토와 관리자 검토
import { ApiError, post } from '/shared/api.js';
import { cfg } from '/shared/config.js';
import { h, on, toast } from '/shared/dom.js';
import { fmtDateTime, testBadge, todayStr } from '/shared/format.js';

const STATUS_BG = { done: '#16a34a', failed: '#dc2626', insufficient: '#b45309' };
const STATUS_TEXT = { done: '분석 완료', failed: '분석 실패', insufficient: '정보 부족' };

const recipientsText = (arr) => (arr || []).map((r) => [r.name, r.company, r.position].filter((x) => x !== undefined).join(', ')).join('\n');
const parseRecipients = (text) => String(text).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const [name = '', company = '', position = ''] = l.split(',').map((x) => x.trim());
  return { name, company, position };
});

/** @param {{ authorGroups: {key: string, label: string}[], actionStatus: Record<string,string>, issueStatus: Record<string,string> }} meta */
export function hazardDef(meta) {
  const opt = (o) => Object.entries(o);
  const authorOptions = meta.authorGroups.map((g) => [g.key, g.label]);

  const aiOutput = (o) => {
    if (!o || typeof o !== 'object') return h`<div class="note">출력 없음</div>`;
    const list = (arr) => (arr?.length ? h`<ul style="margin:2px 0 0 18px;padding:0">${arr.map((x) => h`<li>${x}</li>`)}</ul>` : h`<span class="note">없음</span>`);
    return h`<div class="kv"><b>요약</b><span>${o.summary}</span><b>위험 요인 분류</b><span>${list(o.hazard_categories)}</span>
      <b>추가 확인</b><span>${list(o.concerns)}</span><b>조치 제안</b><span>${list(o.suggested_measures)}</span><b>불확실성</b><span>${o.uncertainty || '-'}</span></div>`;
  };

  return {
    type: 'additional_hazard',
    label: '추가 위험 요인',
    filters: [
      { name: 'q', label: '문서번호 또는 제목' },
      { name: 'actionStatus', label: '조치 상태', type: 'select', blank: '전체', options: opt(meta.actionStatus) },
      { name: 'issueStatus', label: '발행 상태', type: 'select', blank: '전체', options: opt(meta.issueStatus) },
      { name: 'authorCategory', label: '작성자 구분', type: 'select', blank: '전체', options: authorOptions },
      { name: 'company', label: '업체' },
      { name: 'dateFrom', label: '지시일 시작', type: 'date' },
      { name: 'dateTo', label: '지시일 종료', type: 'date' },
    ],
    columns: [
      { label: '문서번호', cell: (r) => h`<b>${r.docNo}</b>` },
      { label: '제목', cell: (r) => r.title },
      { label: '업체', cell: (r) => r.company },
      { label: '지시일', cell: (r) => r.docDate },
      { label: '발행', cell: (r) => meta.issueStatus[r.status] },
      { label: '조치', cell: (r) => h`<span class="badge" style="background:${r.actionStatus === 'done' ? '#16a34a' : r.actionStatus === 'in_progress' ? '#0b74c9' : '#64748b'}">${meta.actionStatus[r.actionStatus]}</span>` },
    ],
    docFields: [
      { name: 'docNo', label: '문서번호 (비우면 자동 부여)', max: 40 },
      { name: 'title', label: '제목', required: true, max: 200 },
      { name: 'docDate', label: '지시일', type: 'date', required: true },
      { name: 'company', label: '대상 업체', max: 100 },
      { name: 'issueStatus', label: '발행 상태', type: 'select', options: opt(meta.issueStatus) },
      { name: 'authorCategory', label: '작성자 구분', type: 'select', options: authorOptions },
      { name: 'data.instruction.location', label: '지시 위치', max: 200 },
      { name: 'data.instruction.content', label: '지시 내용', type: 'textarea', wide: true, max: 3000 },
      { name: 'data.recipients', label: '수신자 (한 줄에 한 명: 이름, 업체, 직책)', type: 'textarea', wide: true, rows: 3, format: recipientsText, parse: parseRecipients },
      { name: 'actionStatus', label: '조치 상태', type: 'select', options: opt(meta.actionStatus) },
      { name: 'data.action.date', label: '조치일', type: 'date' },
      { name: 'data.action.actor', label: '조치자', max: 60 },
      { name: 'data.action.detail', label: '조치 내용', type: 'textarea', wide: true, max: 2000 },
    ],
    blank: () => ({ docDate: todayStr(), status: 'draft', actionStatus: 'none', authorCategory: authorOptions[0]?.[0] }),
    toForm: (rec) => ({ ...rec, issueStatus: rec.status }),

    extras: {
      render(rec) {
        const reviewsOf = (id) => rec.aiReviews.filter((r) => r.aiResultId === id);
        return h`<h3>AI 검토</h3>
          <div class="note">지시 내용과 [지시 사진]을 AI에 보내 위험 요인과 조치 제안을 받습니다. AI 원본 출력은 수정되지 않으며, 관리자 검토 결과와 사유가 별도로 저장됩니다.</div>
          <div class="chips" style="margin:8px 0"><button class="btn pri" data-ai="1">AI 분석 요청</button></div>
          ${rec.aiResults.length ? rec.aiResults.map((a) => h`<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b>AI 결과 #${a.id}</b>
              <span><span class="badge" style="background:${STATUS_BG[a.status]}">${STATUS_TEXT[a.status]}</span> ${testBadge(a.isTest)}</span></div>
            <div class="note">${a.provider} / ${a.model} · ${fmtDateTime(a.createdAt)}</div>
            <div style="margin-top:6px">${a.status === 'failed' ? h`<div class="banner" style="margin:0">${a.errorMessage}</div>` : aiOutput(a.original)}</div>
            ${a.original ? h`<details style="margin-top:6px"><summary class="note" style="cursor:pointer">AI 원본 출력(JSON)</summary><pre class="orig">${JSON.stringify(a.original, null, 2)}</pre></details>` : ''}
            ${reviewsOf(a.id).map((r) => h`<div class="rbox note" style="margin-top:6px"><b>검토: ${cfg.policy.hazardOutcomes.find((o) => o.key === r.outcome)?.label ?? r.outcome}</b> · ${r.reviewerName} · ${fmtDateTime(r.createdAt)}<br>${r.rationale}</div>`)}</div>`)
    : h`<div class="note">아직 AI 분석 결과가 없습니다.</div>`}
          ${rec.aiResults.length ? h`<form id="hzReview" class="rbox"><b>관리자 검토 저장</b><div class="formgrid">
            <label class="f">대상 AI 결과<select name="aiResultId">${rec.aiResults.map((a) => h`<option value="${a.id}">#${a.id} · ${STATUS_TEXT[a.status]} · ${fmtDateTime(a.createdAt)}</option>`)}</select></label>
            <label class="f">검토 결과<select name="outcome">${cfg.policy.hazardOutcomes.map((o) => h`<option value="${o.key}">${o.label}</option>`)}</select></label>
            <label class="f wide">검토 사유(필수)<textarea name="rationale" maxlength="1500" required rows="2"></textarea></label></div>
            <div class="chips"><button class="btn pri" type="submit">검토 저장</button></div></form>` : ''}`;
      },
      bind(root, rec, api) {
        const base = `/api/admin/records/${encodeURIComponent(rec.id)}`;
        on(root, 'click', '[data-ai]', async (b) => {
          b.disabled = true;
          b.textContent = 'AI 분석 중…';
          try { const r = await post(`${base}/ai-review`); toast('AI 분석 결과를 저장했습니다'); api.setRecord(r.record); } catch (e) { toast(e instanceof ApiError ? e.message : 'AI 분석에 실패했습니다'); b.disabled = false; b.textContent = 'AI 분석 요청'; }
        });
        root.addEventListener('submit', async (e) => {
          if (e.target.id !== 'hzReview') return;
          e.preventDefault();
          const fd = Object.fromEntries(new FormData(e.target));
          try { const r = await post(`${base}/hazard-review`, { ...fd, aiResultId: Number(fd.aiResultId) }); toast('검토를 저장했습니다'); api.setRecord(r.record); } catch (err) { toast(err instanceof ApiError ? err.message : '저장에 실패했습니다'); }
        });
      },
    },
  };
}
