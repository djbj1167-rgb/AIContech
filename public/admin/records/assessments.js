// 위험성 평가(최초·수시): 문서 단위 정보 + 평가 항목 표 + 항목별 의견(현장소장·팀장, 안전·보건 담당자)
import { ApiError, del, post, put } from '/shared/api.js';
import { cfg } from '/shared/config.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { fmtDateTime, todayStr } from '/shared/format.js';
import { fieldsHtml, readFields } from './common.js';

const gradeBadge = (label, score) => {
  if (!label) return '-';
  const b = cfg.policy.bands.find((x) => x.label === label);
  return h`<span class="badge" style="background:${b?.color ?? '#64748b'}">${label} ${score}</span>`;
};

const scaleSpec = (name, label) => ({ name, label, type: 'number', min: 1, maxValue: cfg.policy.scaleMax });

function itemSpecs(ongoing) {
  const base = [
    { name: 'workType', label: '작업 종류', max: 80 },
    { name: 'location', label: '위치', max: 120 },
    ...(ongoing ? [{ name: 'subject', label: '대상', max: 120 }] : []),
    { name: 'hazards', label: '위험 요인', type: 'textarea', wide: true, max: 2000 },
    { name: 'incidentType', label: '사고 유형', max: 60 },
    scaleSpec('frequency', `빈도 (1~${cfg.policy.scaleMax})`),
    scaleSpec('severity', `강도 (1~${cfg.policy.scaleMax})`),
    { name: 'priority', label: '우선 관리 항목', type: 'check' },
  ];
  if (!ongoing) return base;
  return [
    ...base,
    { name: 'reductionMeasures', label: '위험 감소 대책', type: 'textarea', wide: true, max: 2000 },
    scaleSpec('residualFrequency', '잔여 빈도'),
    scaleSpec('residualSeverity', '잔여 강도'),
    { name: 'headcount', label: '작업 인원', type: 'number', min: 0 },
    { name: 'assignee', label: '감소 대책 담당자', max: 60 },
    { name: 'verifier', label: '확인자', max: 60 },
    { name: 'workFrom', label: '작업 시작일', type: 'date' },
    { name: 'workTo', label: '작업 종료일', type: 'date' },
  ];
}

/** @param {{ authorGroups: {key: string, label: string}[] }} meta */
export function assessmentDef(meta, { type, label, ongoing, categories }) {
  const groupLabel = (k) => meta.authorGroups.find((g) => g.key === k)?.label ?? k;
  const memo = new Map(); // 문서별로 선택한 항목을 저장·갱신 뒤에도 유지한다.

  const docFields = [
    { name: 'docNo', label: '문서번호 (비우면 자동 부여)', max: 40 },
    { name: 'title', label: '제목', required: true, max: 200 },
    { name: 'category', label: ongoing ? '평가 구분' : '평가 구분', type: 'select', options: categories.map((c) => [c, c]), required: true },
    { name: 'docDate', label: '작성일', type: 'date', required: true },
    { name: 'company', label: '업체', max: 100 },
    { name: 'data.majorWork', label: '주요 공종', max: 120 },
    { name: 'data.managementFrom', label: '관리 기간 시작', type: 'date' },
    { name: 'data.managementTo', label: '관리 기간 종료', type: 'date' },
    ...(ongoing ? [
      { name: 'data.year', label: '평가 연도', type: 'number', min: 2000, maxValue: 2100, required: true },
      { name: 'data.month', label: '평가 월', type: 'number', min: 1, maxValue: 12, required: true },
      { name: 'data.round', label: '평가 회차', type: 'number', min: 1, maxValue: 99, required: true },
    ] : []),
  ];

  const filters = [
    { name: 'q', label: '문서번호 또는 제목' },
    { name: 'category', label: '평가 구분', type: 'select', blank: '전체', options: categories.map((c) => [c, c]) },
    { name: 'company', label: '업체' },
    ...(ongoing ? [
      { name: 'year', label: '평가 연도', type: 'number', min: 2000, maxValue: 2100 },
      { name: 'month', label: '평가 월', type: 'number', min: 1, maxValue: 12 },
      { name: 'round', label: '평가 회차', type: 'number', min: 1, maxValue: 99 },
      { name: 'priority', label: '우선 관리 항목이 있는 문서만', type: 'check', wide: true },
    ] : []),
    { name: 'dateFrom', label: '작성일 시작', type: 'date' },
    { name: 'dateTo', label: '작성일 종료', type: 'date' },
  ];

  const columns = [
    { label: '문서번호', cell: (r) => h`<b>${r.docNo}</b>` },
    { label: '제목', cell: (r) => r.title },
    { label: '구분', cell: (r) => r.category },
    { label: '업체', cell: (r) => r.company },
    ...(ongoing ? [{ label: '회차', cell: (r) => (r.data.year ? `${r.data.year}-${String(r.data.month).padStart(2, '0')} ${r.data.round}회` : '') }] : []),
    { label: '관리 기간', cell: (r) => [r.data.managementFrom, r.data.managementTo].filter(Boolean).join(' ~ ') },
    { label: '항목', cell: (r) => `${r.itemCount}건` },
  ];

  const specs = itemSpecs(ongoing);

  return {
    type,
    label,
    hasItems: true,
    filters,
    columns,
    docFields,
    blank: () => {
      const d = new Date();
      return { docDate: todayStr(), category: categories[0], data: ongoing ? { year: d.getFullYear(), month: d.getMonth() + 1, round: 1 } : {} };
    },
    attachmentOptions: (rec) => ({ itemOptions: rec.items.map((i) => [i.id, `${i.seq}. ${i.workType || i.subject || '항목'}`]) }),

    extras: {
      render: (rec) => h`<h3>평가 항목 (${rec.items.length})</h3><div id="itemArea"></div>`,
      bind(root, rec, api) {
        const area = $('#itemArea', root);
        let sel = memo.get(rec.id) ?? null; // null | 'new' | 항목 ID
        if (sel && sel !== 'new' && !rec.items.some((i) => i.id === sel)) sel = null;
        const base = `/api/admin/records/${encodeURIComponent(rec.id)}`;

        function draw() {
          memo.set(rec.id, sel);
          const item = sel && sel !== 'new' ? rec.items.find((i) => i.id === sel) : null;
          render(area, h`
            ${rec.items.length ? h`<table class="rtable"><thead><tr><th>#</th><th>작업 종류</th><th>위치</th><th>위험 요인</th><th>위험성</th>${ongoing ? h`<th>잔여</th><th>담당·확인</th><th>작업일</th>` : ''}<th>우선</th><th>의견</th></tr></thead><tbody>
              ${rec.items.map((i) => h`<tr class="row ${sel === i.id ? 'sel' : ''}" data-item="${i.id}" style="cursor:pointer"><td>${i.seq}</td><td>${i.workType}${i.subject ? h`<br><span class="note">${i.subject}</span>` : ''}</td><td>${i.location}</td><td>${i.hazards}</td>
                <td>${i.frequency ? h`${i.frequency}×${i.severity}<br>${gradeBadge(i.grade, i.score)}` : '-'}</td>
                ${ongoing ? h`<td>${i.residualFrequency ? h`${i.residualFrequency}×${i.residualSeverity}<br>${gradeBadge(i.residualGrade, i.residualScore)}` : '-'}</td><td>${i.assignee}${i.verifier ? h`<br><span class="note">확인 ${i.verifier}</span>` : ''}</td><td>${[i.workFrom, i.workTo].filter(Boolean).join(' ~ ')}</td>` : ''}
                <td>${i.priority ? h`<span class="badge" style="background:#dc2626">우선</span>` : ''}</td><td>${i.comments.length || ''}</td></tr>`)}</tbody></table>` : h`<div class="note">등록된 평가 항목이 없습니다.</div>`}
            <div class="chips" style="margin-top:8px"><button class="btn pri" data-add="1">+ 항목 추가</button></div>
            ${sel ? h`<form id="itemForm" class="rbox" style="margin-top:8px"><b>${item ? `항목 ${item.seq} 수정` : '새 평가 항목'}</b>${fieldsHtml(specs, item || {})}
              <div class="note" id="itemScore" style="margin:6px 0"></div>
              <div class="chips"><button class="btn pri" type="submit">${item ? '항목 저장' : '항목 추가'}</button>${item ? h`<button class="btn warn" type="button" data-del="1">항목 삭제</button>` : ''}<button class="btn" type="button" data-close="1">닫기</button></div></form>` : ''}
            ${item ? commentsHtml(item) : ''}`);
          if (sel) updScore();
        }

        const commentsHtml = (item) => h`<h3>항목 ${item.seq} 의견</h3>
          ${item.comments.length ? item.comments.map((c) => h`<div class="rbox note" style="margin-bottom:6px"><b>${groupLabel(c.group)}</b> · ${c.authorName} · ${fmtDateTime(c.createdAt)}<br>${c.body}</div>`) : h`<div class="note">등록된 의견이 없습니다.</div>`}
          <form id="commentForm" class="rbox"><div class="formgrid"><label class="f">작성자 구분<select name="group">${meta.authorGroups.map((g) => h`<option value="${g.key}">${g.label}</option>`)}</select></label>
            <label class="f wide">의견<textarea name="body" maxlength="1000" required rows="2"></textarea></label></div><div class="chips"><button class="btn" type="submit">의견 등록</button></div></form>`;

        function updScore() {
          const f = $('#itemForm', area);
          if (!f) return;
          const v = readFields(f, specs);
          const band = (s) => [...cfg.policy.bands].sort((a, b) => b.min - a.min).find((b) => s >= b.min);
          const parts = [];
          if (v.frequency && v.severity) { const s = v.frequency * v.severity; parts.push(`위험성 ${s}점 (${band(s).label})`); }
          if (ongoing && v.residualFrequency && v.residualSeverity) { const s = v.residualFrequency * v.residualSeverity; parts.push(`잔여 ${s}점 (${band(s).label})`); }
          $('#itemScore', area).textContent = parts.join(' · ') || '빈도와 강도를 입력하면 위험성 등급이 계산됩니다.';
        }

        const apply = async (fn, msg) => {
          try { const r = await fn(); toast(msg); api.setRecord(r.record); } catch (e) { toast(e instanceof ApiError ? e.message : '저장에 실패했습니다'); }
        };

        on(area, 'click', '[data-item]', (tr) => { sel = tr.dataset.item; draw(); });
        on(area, 'click', '[data-add]', () => { sel = 'new'; draw(); });
        on(area, 'click', '[data-close]', () => { sel = null; draw(); });
        on(area, 'click', '[data-del]', () => { if (confirm('이 평가 항목을 삭제할까요? 항목의 의견도 함께 삭제됩니다.')) apply(() => del(`${base}/items/${encodeURIComponent(sel)}`), '삭제했습니다'); });
        area.addEventListener('input', (e) => { if (e.target.closest('#itemForm')) updScore(); });
        area.addEventListener('submit', (e) => {
          e.preventDefault();
          if (e.target.id === 'itemForm') {
            const body = readFields(e.target, specs);
            if (sel === 'new') apply(() => post(`${base}/items`, body), '항목을 추가했습니다');
            else apply(() => put(`${base}/items/${encodeURIComponent(sel)}`, body), '항목을 저장했습니다');
          } else if (e.target.id === 'commentForm') {
            const fd = Object.fromEntries(new FormData(e.target));
            apply(() => post(`${base}/items/${encodeURIComponent(sel)}/comments`, fd), '의견을 등록했습니다');
          }
        });
        draw();
      },
    },
  };
}

export const initialAssessmentDef = (meta) => assessmentDef(meta, { type: 'initial_assessment', label: '최초 위험성 평가', ongoing: false, categories: ['최초', '정기'] });
export const ongoingAssessmentDef = (meta) => assessmentDef(meta, { type: 'ongoing_assessment', label: '수시 위험성 평가', ongoing: true, categories: ['상시', '수시'] });
