// 안전 자료: 아차사고, 안전작업허가서, 최초·수시 위험성 평가, 추가 위험 요인
import { get } from '/shared/api.js';
import { $, h, on, render, toast } from '/shared/dom.js';
import { initialAssessmentDef, ongoingAssessmentDef } from './assessments.js';
import { hazardDef } from './hazards.js';
import { nearMiss } from './near-miss.js';
import { workPermit } from './permits.js';
import { mountPanel } from './panel.js';

export async function mount(root, ctx) {
  const meta = await get('/api/admin/records/meta');
  const defs = [
    nearMiss,
    workPermit,
    initialAssessmentDef(meta),
    ongoingAssessmentDef(meta),
    hazardDef(meta),
  ];
  const [typeParam] = ctx.params;
  const active = defs.find((d) => d.type === typeParam) ?? defs[0];

  render(root, h`<div class="page" id="records">
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap"><h2 style="margin:0;font-size:18px;color:var(--tx)">안전 자료</h2>
      <span class="note">${ctx.siteId ? ctx.sites[0]?.name : '권한이 있는 전체 현장'}의 자료를 검색하고 등록·수정합니다.</span></div>
    <div class="subtabs" id="recTabs">${defs.map((d) => h`<button class="btn ${d.type === active.type ? 'on' : ''}" data-type="${d.type}">${d.label}</button>`)}</div>
    <div id="recBox"></div></div>`);

  on($('#recTabs', root), 'click', 'button', (b) => ctx.navigate(`records/${b.dataset.type}`));

  let unmount = null;
  try { unmount = await mountPanel($('#recBox', root), ctx, active); } catch (e) { toast(e.message); }
  return () => unmount?.();
}
