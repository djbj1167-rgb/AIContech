// 접수 한 건의 3D 위치를 보여 주는 읽기 전용 뷰어. 접수 상세(작업자·관리자)에서 쓴다.
import { clamp } from '../dom.js';
import { HOME, buildModel } from './scenes.js';
import { animatePin, makePin } from './pins.js';
import { addLights, Viewer } from './viewer.js';

const THREE = window.THREE;

export function flyParams(d) {
  const n = new THREE.Vector3(...d.dir).normalize();
  return [Math.atan2(n.x, n.z), clamp(Math.acos(clamp(n.y, -1, 1)), 0.35, 2.3), d.modelType === 'bridge' ? 12 : 8.5, d.pos];
}

/**
 * @param {HTMLElement} box 뷰어를 넣을 컨테이너(높이를 CSS로 지정해야 한다)
 * @param {{ id: string, modelType: string, element: string, pos: number[], dir: number[], level: number|null, analysisStatus: string, stopped: boolean }} d
 */
export function createLocationViewer(box, d) {
  box.classList.add('locbox');
  box.innerHTML = '<div class="viewer"></div><div class="vtools"><button class="btn" data-a="pin">위치로 이동</button><button class="btn" data-a="home">전체 보기</button></div>';
  const el = box.querySelector('.viewer');
  const v = new Viewer(el, { bg: 0xe9eff7, minR: 3, maxR: 110, maxPh: 2.4 });
  addLights(v.scene);
  const model = buildModel(d.modelType);
  v.scene.add(model);
  const pin = makePin(d);
  model.add(pin);
  const members = model.userData.members;
  v.hooks.push((dt, t) => {
    animatePin(pin, v.camera, t, { selected: true, modelType: d.modelType });
    for (const m of members) {
      const target = m.userData.member === d.element ? 1 : 0.18;
      m.material.opacity += (target - m.material.opacity) * Math.min(1, dt * 7);
      m.material.depthWrite = m.material.opacity > 0.9;
    }
  });
  const home = HOME[d.modelType];
  const goPin = () => v.view(...flyParams(d));
  v.view(home[0], home[1], home[2], home[3], true);
  goPin();
  box.querySelector('.vtools').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.a === 'pin') goPin();
    else v.view(home[0], home[1], home[2], home[3]);
  });
  return { dispose: () => v.dispose() };
}
