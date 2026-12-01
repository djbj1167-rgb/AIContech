// 교육·퀴즈용 3D 시편. 기준 HTML의 buildSpecimen/Specimen을 모듈로 옮겼다.
import { addLights, Viewer } from './viewer.js';
import { CONC } from './scenes.js';
import { TH, TW, paint } from './paint.js';

const THREE = window.THREE;
const SW = 3.2;
const SH = 2.0;
const SD = 0.7;

function buildSpecimen(type, level, seed) {
  const { cv, bm, meta } = paint(type, level, seed);
  const g = new THREE.Group();
  const disp = [];
  const sideMat = () => new THREE.MeshStandardMaterial({ color: 0xbdbcb6, roughness: 0.95, map: CONC });
  const front = (rx, ox) => {
    const m = new THREE.CanvasTexture(cv);
    const b = new THREE.CanvasTexture(bm);
    m.anisotropy = b.anisotropy = 4;
    if (rx) {
      m.repeat.set(rx, 1); m.offset.set(ox, 0);
      b.repeat.set(rx, 1); b.offset.set(ox, 0);
    }
    disp.push(m, b);
    return new THREE.MeshStandardMaterial({ map: m, bumpMap: b, bumpScale: 0.7, roughness: 0.95 });
  };
  const blockMats = (rx, ox) => {
    const s = sideMat();
    return [s, s, s, s, front(rx, ox), s];
  };

  if (type === 'settle') {
    const step = [0, 0.015, 0.05, 0.16, 0.32][level - 1];
    const tilt = [0, 0, 0.006, 0.025, 0.07][level - 1];
    const left = new THREE.Mesh(new THREE.BoxGeometry(SW / 2, SH, SD), blockMats(0.5, 0));
    left.position.x = -SW / 4;
    const right = new THREE.Mesh(new THREE.BoxGeometry(SW / 2, SH, SD), blockMats(0.5, 0.5));
    right.position.set(SW / 4 + 0.005, -step, 0);
    right.rotation.z = -tilt;
    g.add(left, right);
    disp.push(left.geometry, right.geometry);
  } else {
    const m = new THREE.Mesh(new THREE.BoxGeometry(SW, SH, SD), blockMats());
    g.add(m);
    disp.push(m.geometry);
  }

  meta.rebars.forEach((r) => {
    const rw = Math.max(0.012, (r.r / TW) * SW);
    const len = ((r.x1 - r.x0) / TW) * SW;
    const geo = new THREE.CylinderGeometry(rw, rw, len, 10);
    geo.rotateZ(Math.PI / 2);
    const col = { ok: 0x8a8d90, rust: 0x8d4b24, heavy: 0x6e3517, thin: 0x5d2e14, broken: 0x5d2e14 }[r.state];
    const mm = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, metalness: 0.3 }));
    mm.position.set(((r.x0 + r.x1) / 2 / TW - 0.5) * SW, (0.5 - r.y / TH) * SH, SD / 2 + rw * 0.4);
    g.add(mm);
    disp.push(geo);
  });

  const grid = new THREE.GridHelper(9, 18, 0xaebbd0, 0xcdd6e3);
  grid.position.y = -SH / 2 - 0.35;
  g.add(grid);
  g.userData.dispose = () => disp.forEach((d) => d.dispose && d.dispose());
  return g;
}

export class Specimen {
  constructor(el, tools) {
    this.v = new Viewer(el, { bg: 0xe4eaf2, minR: 2.4, maxR: 14, maxPh: 3.05 });
    addLights(this.v.scene, 1.15);
    this.v.view(0.45, 1.38, 6, [0, 0, 0], true);
    this.auto = true;
    this.cur = null;
    this.v.onUser = () => { this.auto = false; this.btnAuto?.classList.remove('on'); };
    this.v.hooks.push((dt, t) => { if (this.auto && !this.v.dragging) this.v.goal.th = Math.sin(t * 0.55) * 0.85 + 0.2; });
    tools.innerHTML = `<button class="btn" data-v="front">정면</button><button class="btn" data-v="side">측면</button><button class="btn" data-v="top">상면</button><button class="btn" data-v="back">배면</button><button class="btn on" data-v="auto">자동 흔들기</button>`;
    this.btnAuto = tools.querySelector('[data-v=auto]');
    tools.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const k = b.dataset.v;
      if (k === 'auto') {
        this.auto = !this.auto;
        b.classList.toggle('on', this.auto);
        return;
      }
      this.auto = false;
      this.btnAuto.classList.remove('on');
      const m = { front: [0, 1.45], side: [1.45, 1.45], top: [0.3, 0.25], back: [Math.PI, 1.45] }[k];
      this.v.view(m[0], m[1], 6);
    });
  }

  show(type, level, seed) {
    if (this.cur) {
      this.v.scene.remove(this.cur);
      this.cur.userData.dispose();
    }
    this.cur = buildSpecimen(type, level, seed);
    this.v.scene.add(this.cur);
  }

  dispose() {
    this.cur?.userData.dispose();
    this.v.dispose();
  }
}
