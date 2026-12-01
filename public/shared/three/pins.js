// 결함 핀. 단계가 정해지면 단계 색, 분석 전이면 회색 '대기' 핀, 분석 실패·증거 부족이면 '!' 핀을 쓴다.
import { levelColor } from '../config.js';
import { mkCanvas } from './paint.js';

const THREE = window.THREE;
const cache = {};

export function pinKey(d) {
  if (d.level) return d.level;
  return d.analysisStatus === 'failed' || d.analysisStatus === 'insufficient' ? 'failed' : 'pending';
}

export function pinTex(key) {
  if (cache[key]) return cache[key];
  const c = mkCanvas(128, 128);
  const x = c.getContext('2d');
  const color = typeof key === 'number' ? levelColor(key) : key === 'failed' ? '#b45309' : '#94a3b8';
  const label = typeof key === 'number' ? String(key) : key === 'failed' ? '!' : '…';
  x.fillStyle = '#fff';
  x.beginPath();
  x.arc(64, 64, 58, 0, 7);
  x.fill();
  x.fillStyle = color;
  x.beginPath();
  x.arc(64, 64, 50, 0, 7);
  x.fill();
  x.fillStyle = key === 3 ? '#1b1100' : '#fff';
  x.font = 'bold 64px sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(label, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.sharedTexture = true;
  cache[key] = t;
  return t;
}

const RING = (() => {
  const c = mkCanvas(128, 128);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 30, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.8, 'rgba(255,255,255,.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.sharedTexture = true;
  return t;
})();

/**
 * d: { id, modelType, pos, dir, level, analysisStatus, stopped }
 * 표면(pos)에서 법선(dir) 방향으로 막대를 세우고 끝에 번호 스프라이트를 단다.
 */
export function makePin(d) {
  const grp = new THREE.Group();
  const n = new THREE.Vector3(...d.dir).normalize();
  const p = new THREE.Vector3(...d.pos);
  const len = d.modelType === 'bridge' ? 1.7 : 1.3;
  const head = p.clone().addScaledVector(n, len);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.8 }));
  stem.position.copy(p).addScaledVector(n, len / 2);
  stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  stem.renderOrder = 9;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
  tip.position.copy(p);
  tip.renderOrder = 9;
  const sc = d.modelType === 'bridge' ? 2 : 1.6;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTex(pinKey(d)), depthTest: false, transparent: true }));
  sprite.position.copy(head);
  sprite.scale.set(sc, sc, 1);
  sprite.renderOrder = 11;
  sprite.userData.id = d.id;
  const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: RING, color: d.stopped ? '#dc2626' : d.level ? levelColor(d.level) : '#94a3b8', depthTest: false, transparent: true, opacity: 0 }));
  ring.position.copy(head);
  ring.scale.set(sc, sc, 1);
  ring.renderOrder = 10;
  grp.add(stem, tip, sprite, ring);
  grp.userData = { d, head: sprite, ring, sc };
  return grp;
}

/** 카메라 거리에 맞춰 핀 크기를 조절하고, 선택·중지·분석 대기 핀은 링을 깜박인다. */
export function animatePin(pin, camera, t, { selected = false, modelType }) {
  const u = pin.userData;
  const df = Math.max(0.2, Math.min(1.2, camera.position.distanceTo(u.head.position) / (modelType === 'bridge' ? 50 : 36)));
  let s = u.sc * df * (selected ? 1.35 : 1);
  let ro = 0;
  if (u.d.stopped) {
    const k = (Math.sin(t * 7) + 1) / 2;
    ro = 0.55 * k;
    s *= 1 + 0.12 * k;
  } else if (selected) ro = 0.35 + 0.25 * Math.sin(t * 4);
  u.head.scale.set(s, s, 1);
  u.ring.scale.set(s * 1.8, s * 1.8, 1);
  u.ring.material.opacity = ro;
}
