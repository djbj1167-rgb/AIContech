// 사진 큰 화면 + 썸네일. 샘플 접수(실제 사진 없음)는 절차적 시각화로 대신 보여 준다.
import { h, on } from '../dom.js';
import { thumbURL } from '../three/paint.js';

export function galleryHtml(id, photos, sample, label = '현장 사진') {
  if (photos?.length) {
    return h`<img class="photo" data-gal-main="${id}" src="${photos[0].url}" alt="${label}">
      ${photos.length > 1 ? h`<div class="thumbs">${photos.map((p, i) => h`<div class="tb"><img data-gal="${id}" src="${p.url}" alt="${label} ${i + 1}" style="cursor:pointer"></div>`)}</div>` : ''}
      <div class="note" style="margin:4px 0 8px">${label} ${photos.length}장</div>`;
  }
  if (sample) {
    return h`<img class="photo" src="${thumbURL(sample.type, sample.level, sample.seed, 640, true)}" alt="샘플 시각화">
      <div class="note" style="margin:4px 0 8px">샘플 데이터: 실제 사진 대신 절차적으로 만든 시각화입니다.</div>`;
  }
  return h`<div class="card note">등록된 ${label}이 없습니다.</div>`;
}

/** 썸네일 클릭 시 큰 화면을 바꾸는 이벤트 연결. root마다 한 번만 호출한다. */
export function bindGallery(root) {
  on(root, 'click', 'img[data-gal]', (img) => {
    const main = root.querySelector(`[data-gal-main="${img.dataset.gal}"]`);
    if (main) main.src = img.src;
  });
}
