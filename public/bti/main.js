import { REGIONS, GRADE_COLOR, CATEGORY_NAME, fetchRegion, sortByRisk } from '/shared/bti-client.js';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let code = '11';
$('#regions').innerHTML = REGIONS.map(([c, n]) => `<button data-c="${c}">${n}</button>`).join('');
$('#regions').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { code = b.dataset.c; load(); } });
$('#nat').addEventListener('change', load);
async function load() {
  document.querySelectorAll('#regions button').forEach((b) => b.classList.toggle('on', b.dataset.c === code));
  $('#status').textContent = '불러오는 중…'; $('#rows').innerHTML = '';
  try {
    const list = sortByRisk(await fetchRegion(code, {
      includeNational: $('#nat').checked,
      onProgress: ({ done, total, page, pages }) => ($('#status').textContent = `불러오는 중 · ${done + 1}/${total} 묶음 (${page}/${pages}쪽)`),
    }));
    $('#status').textContent = `${list.length.toLocaleString()}건 · 출처: 국토교통부 「전국 교량 및 터널 현황정보」`;
    $('#rows').innerHTML = list.slice(0, 500).map((d) => `<tr>
      <td><span class="g" style="background:${GRADE_COLOR[d.grade]}">${d.grade === 'N' ? '-' : d.grade}</span></td>
      <td>${esc(d.name)}</td><td>${CATEGORY_NAME[d.category]}</td><td>${esc(d.sgg)}</td>
      <td>${d.openYear ?? '-'}</td><td>${esc(d.checkDate || '-')}</td><td>${esc(d.seismic || '-')}</td></tr>`).join('');
  } catch (e) {
    $('#status').textContent = '불러오기 실패: ' + e.message + ' (README의 설정을 확인하세요)';
  }
}
load();
