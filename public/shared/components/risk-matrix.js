// 가능성 × 중대성 위험성 매트릭스. 칸 색은 서버가 내려준 등급 구간(cfg.policy.bands)을 쓴다.
import { cfg } from '../config.js';
import { h } from '../dom.js';

const bandFor = (score) => [...cfg.policy.bands].sort((a, b) => b.min - a.min).find((b) => score >= b.min);

/**
 * @param {Record<string, number>|null} cells '가능성,중대성' → 건수
 * @param {{likelihood:number, severity:number}|null} hi 강조할 칸
 */
export function matrixHtml(cells, hi, small = false) {
  const max = cfg.policy.scaleMax;
  const rows = [];
  for (let s = max; s >= 1; s--) {
    rows.push(h`<span class="mxl">${s}</span>`);
    for (let l = 1; l <= max; l++) {
      const b = bandFor(l * s);
      const n = cells?.[`${l},${s}`] || 0;
      const on = hi && hi.likelihood === l && hi.severity === s;
      rows.push(h`<div class="mxc ${on ? 'hi' : ''}" style="background:${b.color}${n || on ? '' : '66'}" title="가능성 ${l} × 중대성 ${s} = ${l * s}점 (${b.label})">${n || (on ? '●' : '')}</div>`);
    }
  }
  const xs = [];
  for (let l = 1; l <= max; l++) xs.push(h`<span class="mxl">${l}</span>`);
  return h`<div class="mx ${small ? 'sm' : ''}"><div class="mxy">중대성</div><div style="flex:1"><div class="mxg">${rows}<span></span>${xs}</div><div class="mxx" style="text-align:center">가능성 →</div></div></div>`;
}
