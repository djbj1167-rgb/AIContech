// 페이지의 #modal 요소를 쓰는 간단한 모달. 한 번에 하나만 열린다.
import { $ } from '../dom.js';

let onCloseCb = null;

export function openModal(safeHtml, { onClose } = {}) {
  const m = $('#modal');
  closeModal();
  onCloseCb = onClose || null;
  m.innerHTML = String(safeHtml);
  m.hidden = false;
  document.body.style.overflow = 'hidden';
  return m;
}

export function setModal(safeHtml) {
  $('#modal').innerHTML = String(safeHtml);
}

export function closeModal() {
  const m = $('#modal');
  if (m.hidden && !onCloseCb) return;
  m.hidden = true;
  m.innerHTML = '';
  document.body.style.overflow = '';
  const cb = onCloseCb;
  onCloseCb = null;
  cb?.();
}

export const isModalOpen = () => !$('#modal').hidden;

export function initModal() {
  const m = $('#modal');
  m.addEventListener('click', (e) => { if (e.target === m) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isModalOpen()) closeModal(); });
}
