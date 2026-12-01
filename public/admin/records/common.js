// 안전 자료 공통 도구: 입력 항목 정의 → HTML·값 읽기, 첨부, 이력
import { ApiError, postRaw } from '/shared/api.js';
import { $, h, on, toast } from '/shared/dom.js';
import { fileSize, fmtDateTime } from '/shared/format.js';

export const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);

export function setPath(o, p, v) {
  const keys = p.split('.');
  let cur = o;
  keys.slice(0, -1).forEach((k) => { cur = cur[k] ??= {}; });
  cur[keys.at(-1)] = v;
}

/**
 * 입력 항목 하나를 그린다.
 * spec: { name, label, type?: 'text'|'date'|'number'|'textarea'|'select'|'check', options?: [value,label][], max?, rows?, wide?, required?, placeholder?, format?, parse? }
 */
export function fieldHtml(spec, values) {
  const raw = getPath(values, spec.name);
  const v = spec.format ? spec.format(raw) : raw ?? '';
  const common = h`name="${spec.name}" ${spec.required ? 'required' : ''} ${spec.max ? h`maxlength="${spec.max}"` : ''}`;
  let input;
  switch (spec.type) {
    case 'textarea':
      input = h`<textarea ${common} rows="${spec.rows || 3}" placeholder="${spec.placeholder || ''}">${v}</textarea>`;
      break;
    case 'select':
      input = h`<select ${common}>${spec.blank ? h`<option value="">${spec.blank}</option>` : ''}${spec.options.map(([val, label]) => h`<option value="${val}" ${String(val) === String(v) ? 'selected' : ''}>${label}</option>`)}</select>`;
      break;
    case 'check':
      return h`<label class="f chk ${spec.wide ? 'wide' : ''}"><input type="checkbox" name="${spec.name}" ${raw ? 'checked' : ''}> ${spec.label}</label>`;
    case 'number':
      input = h`<input type="number" ${common} value="${v}" min="${spec.min ?? ''}" max="${spec.maxValue ?? ''}">`;
      break;
    case 'date':
      input = h`<input type="date" ${common} value="${v}">`;
      break;
    default:
      input = h`<input type="text" ${common} value="${v}" placeholder="${spec.placeholder || ''}">`;
  }
  return h`<label class="f ${spec.wide ? 'wide' : ''}">${spec.label}${spec.required ? h` <b style="color:#dc2626">*</b>` : ''}${input}</label>`;
}

export const fieldsHtml = (specs, values) => h`<div class="formgrid">${specs.map((s) => fieldHtml(s, values))}</div>`;

/** form 안의 입력값을 spec 이름(점 표기) 구조로 읽는다. 빈 숫자·날짜는 null/빈 문자열로 보낸다. */
export function readFields(form, specs) {
  const out = {};
  for (const s of specs) {
    const el = form.elements[s.name];
    if (!el) continue;
    let v;
    if (s.type === 'check') v = el.checked;
    else if (s.type === 'number') v = el.value === '' ? null : Number(el.value);
    else v = el.value;
    if (s.parse) v = s.parse(v);
    setPath(out, s.name, v);
  }
  return out;
}

/* ---------- 첨부 ---------- */

/**
 * @param {object} rec 문서 상세
 * @param {{ itemOptions?: [string,string][] }} [o] 항목에 붙일 수 있는 문서(위험성 평가)면 항목 목록을 넘긴다.
 */
export function attachmentsHtml(rec, o = {}) {
  const cats = rec.attachmentCategories;
  const itemName = (id) => o.itemOptions?.find(([v]) => v === id)?.[1];
  return h`<h3>첨부 파일 (${rec.attachments.length})</h3>
    <div class="rbox"><div class="formgrid">
      <label class="f">분류<select id="attCat">${cats.map((c) => h`<option value="${c.key}">${c.label}</option>`)}</select></label>
      ${o.itemOptions ? h`<label class="f">연결 항목 (선택)<select id="attItem"><option value="">문서 전체</option>${o.itemOptions.map(([v, l]) => h`<option value="${v}">${l}</option>`)}</select></label>` : ''}
      <label class="f wide">파일 (JPEG·PNG·WebP·PDF)<input type="file" id="attFile" accept="image/jpeg,image/png,image/webp,application/pdf"></label></div>
      <div class="chips"><button class="btn" data-att-upload="1" type="button">업로드</button></div></div>
    ${cats.map((c) => {
    const files = rec.attachments.filter((f) => f.category === c.key);
    return files.length ? h`<div style="margin-top:8px"><b>${c.label}</b> <span class="note">${files.length}건</span>
        <div class="attlist">${files.map((f) => h`<div class="att">${f.mime.startsWith('image/') ? h`<a href="${f.url}" target="_blank" rel="noopener"><img src="${f.url}" alt="${f.name}"></a>` : h`<span class="pdf">PDF</span>`}
          <div><a href="${f.url}?download=1">${f.name}</a><div class="note">${fileSize(f.size)} · ${fmtDateTime(f.createdAt)}${f.itemId ? ` · ${itemName(f.itemId) || '항목'}` : ''}</div></div></div>`)}</div></div>` : '';
  })}`;
}

/** 업로드 버튼 이벤트 연결. 성공하면 갱신된 문서를 onDone에 넘긴다. */
export function bindAttachments(root, recId, onDone) {
  on(root, 'click', '[data-att-upload]', async (btn) => {
    const file = $('#attFile', root).files[0];
    if (!file) return toast('올릴 파일을 선택하세요');
    const cat = $('#attCat', root).value;
    const item = $('#attItem', root)?.value || '';
    const params = new URLSearchParams({ category: cat, name: file.name });
    if (item) params.set('itemId', item);
    btn.disabled = true;
    try {
      const r = await postRaw(`/api/admin/records/${encodeURIComponent(recId)}/attachments?${params}`, file);
      toast('첨부했습니다');
      onDone(r.record);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : '업로드에 실패했습니다');
      btn.disabled = false;
    }
  });
}

/* ---------- 이력 ---------- */

const EVENT = {
  record_created: '문서 등록', record_updated: '문서 수정', item_added: '평가 항목 추가', item_updated: '평가 항목 수정', item_deleted: '평가 항목 삭제',
  comment_added: '의견 등록', attachment_added: '첨부 추가', hazard_ai_requested: 'AI 분석 요청', hazard_reviewed: 'AI 검토 저장',
};
const CHANGED = { doc_no: '문서번호', title: '제목', company: '업체', category: '구분', work_type: '작업 종류', doc_date: '작성일', status: '상태', action_status: '조치 상태', author_category: '작성자 구분', data: '내용' };

function detailText(e) {
  const d = e.detail || {};
  if (e.event === 'record_updated') return `변경: ${(d.changed || []).map((k) => CHANGED[k] || k).join(', ')}`;
  if (e.event === 'attachment_added') return d.name || '';
  if (e.event === 'hazard_reviewed') return d.outcome || '';
  return '';
}

export const historyHtml = (history) => h`<h3>변경 이력</h3><div class="log">${history.slice().reverse().map((e) => h`${fmtDateTime(e.at)} · <b>${EVENT[e.event] || e.event}</b>${e.actorName ? ` (${e.actorName})` : ''}${detailText(e) ? h` · ${detailText(e)}` : ''}<br>`)}</div>`;
