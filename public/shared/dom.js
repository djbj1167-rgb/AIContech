// DOM 도우미. h`...` 템플릿은 끼워 넣는 값을 자동으로 이스케이프한다(XSS 방지).
// 이미 안전한 HTML 조각은 h`...` 결과나 raw()로만 끼워 넣을 수 있다.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ENT[c]);
export const raw = (s) => new Safe(String(s ?? ''));

const val = (v) => {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(val).join('');
  return esc(v);
};

export const h = (strings, ...vals) => new Safe(strings.reduce((out, s, i) => out + s + (i < vals.length ? val(vals[i]) : ''), ''));

export function render(el, safe) {
  el.innerHTML = safe instanceof Safe ? safe.s : esc(safe);
}

/** 이벤트 위임: root 안에서 selector에 맞는 요소를 클릭하면 handler(el, event)를 호출한다. */
export function on(root, type, selector, handler) {
  root.addEventListener(type, (e) => {
    const t = e.target.closest?.(selector);
    if (t && root.contains(t)) handler(t, e);
  });
}

let toastTimer;
export function toast(message) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = message;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}

export function download(url) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
