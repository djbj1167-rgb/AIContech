// 안전 교육: 결함 종류와 1~5단계 학습 카드, 3D 시편, 위험 설명·관찰 기준·대응 지침
import { get } from '/shared/api.js';
import { levelColor, levelName } from '/shared/config.js';
import { $, h, on, render } from '/shared/dom.js';
import { levelBadge } from '/shared/format.js';
import { Specimen } from '/shared/three/specimen.js';
import { thumbURL } from '/shared/three/paint.js';

export async function mount(root, ctx) {
  const data = await get('/api/field/training');
  const types = Object.keys(data.types);
  const [pType, pLevel] = ctx.params;
  const state = { type: types.includes(pType) ? pType : 'crack', level: Math.min(5, Math.max(1, Number(pLevel) || 3)) };
  const seedOf = (t, l) => 100 + types.indexOf(t) * 10 + l;

  root.innerHTML = `<section class="view" id="learn">
    <div class="vwrap"><div class="viewer" id="v-learn"></div><div class="vtools" id="learnTools"></div>
      <div class="vhint">드래그로 시편을 돌려보세요 · 휠: 확대 · 균열폭은 이해를 돕기 위해 확대 표현</div>
      <div class="strip" id="learnStrip"></div></div>
    <aside class="side right" id="learnInfo"></aside></section>`;
  const sp = new Specimen($('#v-learn'), $('#learnTools'));

  function draw() {
    const { type, level } = state;
    const c = data.cards[type][level];
    sp.show(type, level, seedOf(type, level));
    render($('#learnStrip'), h`${[1, 2, 3, 4, 5].map((l) => h`<div class="th ${l === level ? 'on' : ''}" data-l="${l}"><img style="width:100%;display:block" src="${thumbURL(type, l, seedOf(type, l), 220, true)}" alt="${data.types[type]} ${l}단계"><span style="color:${levelColor(l)}">${l}단계 ${levelName(l)}</span></div>`)}`);
    const lo = level > 1 ? data.cards[type][level - 1] : null;
    const hi = level < 5 ? data.cards[type][level + 1] : null;
    render($('#learnInfo'), h`
      <h2>1~5단계 학습카드</h2>
      <div class="chips" style="margin-bottom:10px">${types.map((k) => h`<button class="btn ${k === type ? 'on' : ''}" data-t="${k}">${data.types[k]}</button>`)}</div>
      <div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:16px">${data.types[type]}</b>${levelBadge(level)}</div>
        <div class="kv" style="margin-top:10px"><b>측정치</b><span>${c.measurement}</span><b>동반 현상</b><span>${c.accompanying}</span></div></div>
      <h3>위험 설명</h3>
      <div class="card" style="border-color:${levelColor(level)}">${c.risk}</div>
      <h3>관찰·분류 기준</h3>
      <div class="card"><div class="kv"><b>관찰 포인트</b><span>${c.observe}</span><b>단계 경계 기준</b><span>${c.boundary}</span></div></div>
      <h3>대응 지침</h3>
      <div class="card"><div class="kv"><b>이 단계 공통</b><span>${data.levels[level].guidance}</span><b>${data.types[type]} 대응</b><span>${c.response}</span></div></div>
      <h3>바로 아래 / 위 단계와 비교</h3>
      <div class="cmp"><div class="card note">${lo ? h`<b style="color:${levelColor(level - 1)}">${level - 1}단계</b><br>${lo.measurement}<br>${lo.accompanying}` : '가장 낮은 단계'}</div>
        <div class="card note">${hi ? h`<b style="color:${levelColor(level + 1)}">${level + 1}단계</b><br>${hi.measurement}<br>${hi.accompanying}` : '가장 높은 단계'}</div></div>
      <div class="chips"><button class="btn" data-n="-1" ${level === 1 ? 'disabled' : ''}>이전 단계</button><button class="btn" data-n="1" ${level === 5 ? 'disabled' : ''}>다음 단계</button>
        <button class="btn pri" data-q="1">이 유형으로 퀴즈 풀기</button></div>
      ${data.status === 'draft' ? h`<p class="note" style="margin-top:10px">※ ${data.statusNote} 시편 질감은 절차적으로 생성한 교육용 시각화입니다.</p>` : ''}`);
  }

  on($('#learnInfo'), 'click', 'button', (b) => {
    if (b.dataset.t) { state.type = b.dataset.t; draw(); }
    else if (b.dataset.n) { state.level = Math.min(5, Math.max(1, state.level + Number(b.dataset.n))); draw(); }
    else if (b.dataset.q) ctx.navigate(`quiz/${state.type}`);
  });
  on($('#learnStrip'), 'click', '.th', (t) => { state.level = Number(t.dataset.l); draw(); });
  draw();
  return () => sp.dispose();
}
