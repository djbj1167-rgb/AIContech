// 사진 선택·미리보기. 큰 사진은 긴 변 1280px JPEG으로 줄이고 촬영 시각을 새겨 data URL로 만든다.
import { esc, toast } from '../dom.js';
import { mkCanvas } from '../three/paint.js';

const pad = (n) => String(n).padStart(2, '0');

export function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const s = Math.min(1, 1280 / Math.max(im.width, im.height));
        const c = mkCanvas(Math.round(im.width * s), Math.round(im.height * s));
        const x = c.getContext('2d');
        x.drawImage(im, 0, 0, c.width, c.height);
        const t = new Date();
        const ts = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
        const fs = Math.max(14, (c.width / 50) | 0);
        x.font = `bold ${fs}px sans-serif`;
        const bar = Math.max(26, (c.width / 38) | 0);
        x.fillStyle = 'rgba(0,0,0,.55)';
        x.fillRect(0, c.height - bar, x.measureText(ts).width + 16, bar);
        x.fillStyle = '#fff';
        x.fillText(ts, 8, c.height - 8);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      im.onerror = reject;
      im.src = fr.result;
    };
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
}

/**
 * 사진 선택 UI를 root 안에 그린다.
 * @returns {{ photos: () => string[], clear: () => void, setPhotos: (p: string[]) => void }}
 */
export function createPhotoPicker(root, { max = 6, camera = true, onChange } = {}) {
  let photos = [];
  root.innerHTML = `
    <div class="drop">사진을 여기로 끌어놓거나 아래 버튼으로 추가하세요</div>
    <div class="chips">${camera ? '<button type="button" class="btn pri" data-pp="cam">카메라 촬영</button>' : ''}<button type="button" class="btn" data-pp="alb">앨범·파일 선택</button></div>
    <input type="file" accept="image/*" capture="environment" hidden data-pp-in="cam">
    <input type="file" accept="image/*" multiple hidden data-pp-in="alb">
    <div class="thumbs" data-pp-thumbs></div>`;
  const drop = root.querySelector('.drop');
  const thumbs = root.querySelector('[data-pp-thumbs]');

  const draw = () => {
    thumbs.innerHTML = photos.map((p, i) => `<div class="tb"><img src="${esc(p)}" alt="추가한 사진 ${i + 1}"><button type="button" data-pp-rm="${i}" aria-label="사진 삭제">×</button></div>`).join('')
      || '<span class="note">추가된 사진이 없습니다</span>';
    onChange?.(photos);
  };
  const add = async (files) => {
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      if (photos.length >= max) { toast(`사진은 최대 ${max}장까지 가능합니다`); break; }
      try { photos.push(await readPhoto(f)); } catch { toast('사진을 읽지 못했습니다'); }
    }
    draw();
  };

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pp === 'cam') root.querySelector('[data-pp-in=cam]').click();
    else if (b.dataset.pp === 'alb') root.querySelector('[data-pp-in=alb]').click();
    else if (b.dataset.ppRm !== undefined) { photos.splice(Number(b.dataset.ppRm), 1); draw(); }
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('input[type=file]')) add(e.target.files).then(() => { e.target.value = ''; });
  });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    if (ev === 'drop') add(e.dataTransfer.files);
  }));
  draw();
  return {
    photos: () => photos.slice(),
    clear() { photos = []; draw(); },
    setPhotos(p) { photos = p.slice(); draw(); },
  };
}
