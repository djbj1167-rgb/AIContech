// 안전 자료 공통 화면: 검색 조건 + 결과 목록 + 선택한 문서의 상세·편집
// 유형별 차이는 def(필터, 목록 열, 입력 항목, 추가 영역)로 받는다.
import { ApiError, get, post, put, qs } from '/shared/api.js';
import { $, download, h, on, render, toast } from '/shared/dom.js';
import { fmtDateTime } from '/shared/format.js';
import { attachmentsHtml, bindAttachments, fieldsHtml, historyHtml, readFields } from './common.js';

/**
 * @param {HTMLElement} box
 * @param {object} ctx 앱 컨텍스트(siteId, sites 등)
 * @param {object} def 유형 정의
 */
export async function mountPanel(box, ctx, def) {
  const S = { filters: {}, list: [], count: 0, sel: null, rec: null, gone: false };
  const siteOptions = () => ctx.sites.map((s) => [s.id, s.name]);

  render(box, h`<div class="recgrid">
    <section class="reclist"><form id="recFilter" class="rbox"></form><div id="recResults"></div></section>
    <section class="recdetail" id="recDetail"></section></div>`);
  const filterForm = $('#recFilter', box);
  const results = $('#recResults', box);
  const detail = $('#recDetail', box);

  function drawFilters() {
    render(filterForm, h`<b>${def.label} 검색</b>${fieldsHtml(def.filters, S.filters)}
      <div class="chips" style="margin-top:8px"><button class="btn pri" type="submit">검색</button><button class="btn" type="button" data-reset="1">초기화</button></div>`);
  }

  function drawList() {
    render(results, h`<div class="listhead"><b>${def.label}</b> <span class="note">검색 결과 ${S.count}건${ctx.siteId ? '' : ' · 권한이 있는 전체 현장'}</span><span style="flex:1"></span>
        <button class="btn" data-csv="1">목록 CSV</button><button class="btn pri" data-new="1">+ 새 문서</button></div>
      ${S.list.length ? h`<table class="rtable"><thead><tr><th>현장</th>${def.columns.map((c) => h`<th>${c.label}</th>`)}</tr></thead><tbody>
        ${S.list.map((r) => h`<tr class="row ${S.sel === r.id ? 'sel' : ''}" data-id="${r.id}" style="cursor:pointer"><td>${r.siteName}</td>${def.columns.map((c) => h`<td>${c.cell(r)}</td>`)}</tr>`)}</tbody></table>`
    : h`<div class="card note">조건에 맞는 문서가 없습니다.</div>`}`);
  }

  async function loadList() {
    const r = await get(`/api/admin/records${qs({ type: def.type, siteId: ctx.siteId, ...S.filters })}`);
    if (S.gone) return;
    S.list = r.records;
    S.count = r.count;
    drawList();
  }

  /* ---------- 상세 ---------- */
  function docSpecs(isNew) {
    return isNew ? [{ name: 'siteId', label: '현장', type: 'select', options: siteOptions(), required: true }, ...def.docFields] : def.docFields;
  }

  function drawDetail() {
    if (S.sel === null) {
      render(detail, h`<div class="card note">왼쪽 목록에서 문서를 선택하거나 [+ 새 문서]를 눌러 등록하세요. 검색 조건이나 현장을 바꾸면 선택이 해제됩니다.</div>`);
      return;
    }
    const isNew = S.sel === 'new';
    const rec = isNew ? { ...def.blank(), siteId: ctx.siteId || ctx.sites[0]?.id } : S.rec;
    const values = def.toForm ? def.toForm(rec) : rec;
    const specs = docSpecs(isNew);
    render(detail, h`
      <div class="listhead"><b style="font-size:15px">${isNew ? `새 ${def.label}` : `${rec.docNo} · ${rec.title}`}</b>
        ${isNew ? '' : h`<span class="note">${rec.siteName} · 작성 ${rec.authorName || '-'} · 수정 ${fmtDateTime(rec.updatedAt)}</span>`}</div>
      <form id="docForm" class="rbox">${fieldsHtml(specs, values)}
        <div class="chips" style="margin-top:8px"><button class="btn pri" type="submit">${isNew ? '등록' : '저장'}</button>${isNew ? h`<button class="btn" type="button" data-cancel="1">취소</button>` : ''}</div></form>
      ${isNew ? h`<div class="note" style="margin-top:8px">문서를 등록한 뒤에 첨부 파일${def.hasItems ? '과 평가 항목' : ''}을 추가할 수 있습니다.</div>` : h`<div id="recExtras">${def.extras?.render(rec) ?? ''}</div>
        <div id="recAtt">${attachmentsHtml(rec, def.attachmentOptions?.(rec))}</div>${historyHtml(rec.history)}`}`);
    if (!isNew) {
      const extras = $('#recExtras', detail);
      if (extras) def.extras?.bind(extras, rec, api);
      bindAttachments($('#recAtt', detail), rec.id, (next) => api.setRecord(next));
    }
  }

  const api = {
    /** 서버가 돌려준 최신 문서로 상세를 다시 그린다. */
    setRecord(rec) {
      S.rec = rec;
      S.sel = rec.id;
      drawDetail();
      loadList().catch(() => {});
    },
    toast,
    ctx,
  };

  async function select(id) {
    S.sel = id;
    drawList();
    try {
      const r = await get(`/api/admin/records/${encodeURIComponent(id)}`);
      if (S.gone || S.sel !== id) return;
      S.rec = r.record;
      drawDetail();
    } catch (e) { toast(e.message); }
  }

  /* ---------- 이벤트 ---------- */
  filterForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = readFields(filterForm, def.filters);
    S.filters = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v !== null && v !== false));
    S.sel = null; S.rec = null; // 검색 조건이 바뀌면 선택을 해제한다.
    drawDetail();
    loadList().catch((err) => toast(err.message));
  });
  on(filterForm, 'click', '[data-reset]', () => {
    S.filters = {}; S.sel = null; S.rec = null;
    drawFilters(); drawDetail();
    loadList().catch((err) => toast(err.message));
  });
  on(results, 'click', 'tr.row', (tr) => select(tr.dataset.id));
  on(results, 'click', '[data-new]', () => { S.sel = 'new'; S.rec = null; drawList(); drawDetail(); });
  on(results, 'click', '[data-csv]', () => download(`/api/admin/records/export.csv${qs({ type: def.type, siteId: ctx.siteId, ...S.filters })}`));
  on(detail, 'click', '[data-cancel]', () => { S.sel = null; drawList(); drawDetail(); });

  detail.addEventListener('submit', async (e) => {
    if (e.target.id !== 'docForm') return;
    e.preventDefault();
    const isNew = S.sel === 'new';
    const body = readFields(e.target, docSpecs(isNew));
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const r = isNew ? await post('/api/admin/records', { type: def.type, ...body }) : await put(`/api/admin/records/${encodeURIComponent(S.sel)}`, body);
      toast(isNew ? '등록했습니다' : '저장했습니다');
      api.setRecord(r.record);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '저장에 실패했습니다');
      btn.disabled = false;
    }
  });

  drawFilters();
  drawDetail();
  try { await loadList(); } catch (e) { toast(e.message); }
  return () => { S.gone = true; };
}
