// 자체 오빗 컨트롤 3D 뷰어. THREE는 /vendor/three.min.js가 만든 전역 객체를 쓴다.
import { clamp } from '../dom.js';

const THREE = window.THREE;
export const VIEWERS = new Set();
let lastT = performance.now();
let looping = false;

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  VIEWERS.forEach((v) => { if (v.el.offsetParent) v.frame(dt); });
}

export class Viewer {
  constructor(el, o = {}) {
    this.el = el;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(o.bg ?? 0xe9eff7);
    this.camera = new THREE.PerspectiveCamera(o.fov || 45, 1, 0.1, 800);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    el.appendChild(this.renderer.domElement);
    this.cur = { th: 0.6, ph: 1.2, r: 10, t: new THREE.Vector3() };
    this.goal = { th: 0.6, ph: 1.2, r: 10, t: new THREE.Vector3() };
    this.minR = o.minR || 2;
    this.maxR = o.maxR || 120;
    this.minPh = 0.05;
    this.maxPh = o.maxPh || 3.0;
    this.hooks = [];
    this.time = 0;
    this.pickables = [];
    this.ray = new THREE.Raycaster();
    this.ptrs = new Map();
    this.dragging = false;
    this.disposed = false;

    const cv = this.renderer.domElement;
    cv.style.touchAction = 'none';
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    let moved = 0;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      this.dragging = true;
      this.onUser?.();
    });
    cv.addEventListener('pointermove', (e) => {
      const p = this.ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (this.ptrs.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        if ((e.buttons & 2) || e.shiftKey) {
          const s = this.cur.r * 0.0016;
          const rt = new THREE.Vector3(Math.cos(this.cur.th), 0, -Math.sin(this.cur.th));
          this.goal.t.addScaledVector(rt, -dx * s);
          this.goal.t.y += dy * s;
          this.cur.t.copy(this.goal.t);
        } else {
          this.goal.th -= dx * 0.008;
          this.goal.ph = clamp(this.goal.ph - dy * 0.008, this.minPh, this.maxPh);
          this.cur.th = this.goal.th;
          this.cur.ph = this.goal.ph;
        }
      } else if (this.ptrs.size === 2) {
        const other = [...this.ptrs.entries()].find(([id]) => id !== e.pointerId)[1];
        const pd = Math.hypot(p.x - other.x, p.y - other.y);
        const nd = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (nd > 0) {
          this.goal.r = clamp(this.goal.r * pd / nd, this.minR, this.maxR);
          this.cur.r = this.goal.r;
        }
      }
      p.x = e.clientX;
      p.y = e.clientY;
    });
    const up = (e) => {
      if (!this.ptrs.has(e.pointerId)) return;
      if (moved < 6 && this.ptrs.size === 1 && this.onClick) this.onClick(e);
      this.ptrs.delete(e.pointerId);
      if (!this.ptrs.size) this.dragging = false;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.goal.r = clamp(this.goal.r * Math.exp(e.deltaY * 0.0012), this.minR, this.maxR);
      this.onUser?.();
    }, { passive: false });

    VIEWERS.add(this);
    if (!looping) { looping = true; requestAnimationFrame(loop); }
  }

  view(th, ph, r, t, instant) {
    const g = this.goal;
    if (th != null) g.th = th;
    if (ph != null) g.ph = clamp(ph, this.minPh, this.maxPh);
    if (r != null) g.r = clamp(r, this.minR, this.maxR);
    if (t) g.t.set(t[0], t[1], t[2]);
    if (instant) this.sync();
  }

  sync() {
    this.cur.th = this.goal.th;
    this.cur.ph = this.goal.ph;
    this.cur.r = this.goal.r;
    this.cur.t.copy(this.goal.t);
  }

  _ndc(e) {
    const rc = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
  }

  /** 지정한 메시들 중 클릭한 표면의 교차 정보와 광선 방향 */
  pickHit(e, objs) {
    this.ray.setFromCamera(this._ndc(e), this.camera);
    const hits = this.ray.intersectObjects(objs, false);
    return hits.length ? { hit: hits[0], ray: this.ray.ray.direction.clone() } : null;
  }

  /** pickables 중 클릭한 오브젝트 */
  pick(e) {
    this.ray.setFromCamera(this._ndc(e), this.camera);
    const hits = this.ray.intersectObjects(this.pickables, false);
    return hits.length ? hits[0].object : null;
  }

  frame(dt) {
    if (this.disposed) return;
    const { el } = this;
    const w = el.clientWidth;
    const hgt = el.clientHeight;
    if (!w || !hgt) return;
    const cv = this.renderer.domElement;
    const pr = this.renderer.getPixelRatio();
    if (cv.width !== Math.round(w * pr) || cv.height !== Math.round(hgt * pr)) {
      this.renderer.setSize(w, hgt, false);
      cv.style.width = '100%';
      cv.style.height = '100%';
      this.camera.aspect = w / hgt;
      this.camera.updateProjectionMatrix();
    }
    this.time += dt;
    this.hooks.forEach((f) => f(dt, this.time));
    const k = 1 - Math.exp(-dt * 6);
    const c = this.cur;
    const g = this.goal;
    c.th += (g.th - c.th) * k;
    c.ph += (g.ph - c.ph) * k;
    c.r += (g.r - c.r) * k;
    c.t.lerp(g.t, k);
    const sp = Math.sin(c.ph);
    this.camera.position.set(c.t.x + c.r * sp * Math.sin(c.th), c.t.y + c.r * Math.cos(c.ph), c.t.z + c.r * sp * Math.cos(c.th));
    this.camera.lookAt(c.t);
    this.renderer.render(this.scene, this.camera);
  }

  /** 화면을 떠날 때 호출해 WebGL 컨텍스트와 GPU 자원을 반환한다. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    VIEWERS.delete(this);
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((m) => {
        if (!m.map?.sharedTexture) m.map?.dispose?.();
        m.bumpMap?.dispose?.();
        m.dispose?.();
      });
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.domElement.remove();
  }
}

export function addLights(sc, k = 1) {
  sc.add(new THREE.HemisphereLight(0xffffff, 0x8d99aa, 0.95 * k));
  const d = new THREE.DirectionalLight(0xffffff, 0.85 * k);
  d.position.set(30, 40, 25);
  sc.add(d);
  const f = new THREE.DirectionalLight(0x9db8ff, 0.35 * k);
  f.position.set(-25, 15, -20);
  sc.add(f);
}
