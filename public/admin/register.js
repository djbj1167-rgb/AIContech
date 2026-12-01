// 위험성 평가표(구 발주처 결함표). 화면과 CSV는 서버가 만든 같은 행 데이터를 쓰며, 확정 전 값은 '확정 대기'로 표시한다.
import { get, qs } from '/shared/api.js';
import { $, download, h, on, render, toast } from '/shared/dom.js';
import { levelBadge } from '/shared/format.js';

export async function mount(root, ctx) {
  root.innerHTML = '<div class="page printable" id="report"></div>';
  const page = $('#report');
  let gone = false;

  async function load() {
    const reg = await get(`/api/admin/register${qs({ siteId: ctx.siteId })}`);
    if (gone) return;
    const wide = new Set(['rationale', 'stop', 'location']);
    render(page, h`
      <div class="noprint" style="display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap"><h2 style="margin:0;font-size:18px;color:var(--tx)">${reg.title}</h2>
        <span class="note">현장 접수의 위치·결함·AI 분류·최종 판정·위험성·조치 상태를 한 표로 봅니다.</span><span style="flex:1"></span>
        <button class="btn pri" id="csvBtn">CSV(엑셀) 내보내기</button><button class="btn" id="prtBtn">인쇄 / PDF 저장</button></div>
      <div class="sumgrid noprint"><div class="card"><span class="note">전체 접수</span><b>${reg.counts.total}건</b></div>
        <div class="card"><span class="note">최종 판정 확정 대기</span><b style="color:var(--l3)">${reg.counts.pending}건</b></div>
        <div class="card"><span class="note">확정 완료</span><b style="color:var(--l1)">${reg.counts.total - reg.counts.pending}건</b></div></div>
      <h2 class="onlyprint">${reg.title}</h2>
      <table class="rtable"><thead><tr>${reg.columns.map((c) => h`<th>${c.label}</th>`)}</tr></thead><tbody>
        ${reg.rows.map((r) => h`<tr>${reg.columns.map((c) => {
    const v = r.cells[c.key];
    if (c.key === 'finalClass' && r.level && !r.pending) return h`<td>${v} ${levelBadge(r.level)}</td>`;
    if ((c.key === 'finalClass' || c.key === 'finalRisk') && r.pending) return h`<td><span class="pill" style="background:#fef3c7;color:#92400e">${v}</span></td>`;
    if (c.key === 'finalRisk' && r.gradeColor) return h`<td style="border-left:4px solid ${r.gradeColor}">${v}</td>`;
    return h`<td ${wide.has(c.key) ? h`style="min-width:160px"` : ''}>${v}</td>`;
  })}</tr>`)}</tbody></table>
      <p class="note">※ AI 분류와 위험성은 참고용이며, 관리자가 확정하기 전까지 '확정 대기'로 표시됩니다. ${reg.policyStatus === 'example' ? '위험성 등급 구간과 조치 기한은 승인 전 예시 값입니다.' : ''}</p>`);
  }

  on(page, 'click', '#csvBtn', () => download(`/api/admin/register/export.csv${qs({ siteId: ctx.siteId })}`));
  on(page, 'click', '#prtBtn', () => window.print());

  try { await load(); } catch (e) { toast(e.message); }
  return () => { gone = true; };
}
