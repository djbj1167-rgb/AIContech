// 교량·터널 3D 모델. 부재 이름(userData.member)은 서버의 server/config/models.js 목록과 같아야 한다.
import { mkCanvas, rng } from './paint.js';

const THREE = window.THREE;

/** 콘크리트 공통 질감 */
export const CONC = (() => {
  const c = mkCanvas(256, 256);
  const x = c.getContext('2d');
  const R = rng(7);
  x.fillStyle = '#b9b8b2';
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    x.fillStyle = R() < 0.5 ? `rgba(90,90,85,${0.1 + R() * 0.2})` : `rgba(235,235,230,${0.1 + R() * 0.2})`;
    x.fillRect(R() * 256, R() * 256, 1 + R() * 1.5, 1 + R() * 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.sharedTexture = true; // 여러 뷰어가 함께 쓰므로 뷰어를 닫을 때 해제하지 않는다.
  return t;
})();

const concrete = (color, op = 1) => new THREE.MeshStandardMaterial({
  color, roughness: 0.92, map: CONC, transparent: true, opacity: op, side: THREE.DoubleSide,
});

function addMember(group, geo, pos, color, member, rot) {
  const m = new THREE.Mesh(geo, concrete(color));
  m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  m.userData.member = member;
  group.userData.members.push(m);
  group.add(m);
  return m;
}

export function buildBridge() {
  const g = new THREE.Group();
  g.userData.members = [];
  addMember(g, new THREE.BoxGeometry(40, 0.6, 8.6), [0, 8.3, 0], 0xa8a8a2, '데크 슬래브');
  [-3, -1, 1, 3].forEach((z, i) => addMember(g, new THREE.BoxGeometry(38, 1.4, 0.5), [0, 7.3, z], 0xb0afa9, `거더 G${i + 1}`));
  [-6, 6].forEach((x, i) => {
    addMember(g, new THREE.BoxGeometry(2, 0.8, 7), [x, 6.2, 0], 0xa3a29c, `P${i + 1} 교각 캡`);
    [-2, 2].forEach((z) => addMember(g, new THREE.CylinderGeometry(0.6, 0.6, 5.8, 24), [x, 2.9, z], 0xb5b4ae, `P${i + 1} 교각 기둥`));
  });
  [-19, 19].forEach((x, i) => addMember(g, new THREE.BoxGeometry(2, 6.6, 8.5), [x, 3.3, 0], 0x9d9c97, `A${i + 1} 교대`));
  [-4, 4].forEach((z) => addMember(g, new THREE.BoxGeometry(40, 1, 0.3), [0, 9.1, z], 0xc2c1bb, '난간·파라펫'));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0xd3dce8, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  g.add(ground);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(26, 200), new THREE.MeshStandardMaterial({ color: 0x3a78a8, roughness: 1, transparent: true, opacity: 0.75 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.08;
  g.add(water);
  const grid = new THREE.GridHelper(200, 40, 0xaebbd0, 0xc6d0df);
  grid.position.y = 0.02;
  g.add(grid);
  return g;
}

export function buildTunnel() {
  const g = new THREE.Group();
  g.userData.members = [];
  const ts = 2.7925;
  const tl = Math.PI * 1.5;
  const shell = (R, color, member) => {
    const geo = new THREE.CylinderGeometry(R, R, 40, 72, 1, true, ts, tl);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 4, 0);
    const m = new THREE.Mesh(geo, concrete(color));
    m.userData.member = member;
    g.userData.members.push(m);
    g.add(m);
  };
  shell(5.5, 0x6f6e69, '1차 라이닝(숏크리트)');
  shell(4.9, 0xb8b7b1, '2차 라이닝');
  addMember(g, new THREE.BoxGeometry(6.2, 0.4, 40), [0, -0.2, 0], 0x55565a, '노면 슬래브');
  addMember(g, new THREE.BoxGeometry(0.7, 0.5, 40), [-3.2, 0.05, 0], 0x9a9993, '배수구조물(측구)');
  for (let z = -20; z <= 20; z += 4) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.05, 6, 72, tl), new THREE.MeshStandardMaterial({ color: 0x6b6a65, roughness: 1 }));
    t.position.set(0, 4, z);
    t.rotation.z = (70 * Math.PI) / 180;
    g.add(t);
  }
  const lp = new THREE.PointLight(0xfff2d0, 0.35, 60);
  lp.position.set(0, 6, 0);
  g.add(lp);
  for (let z = -16; z <= 16; z += 8) {
    const l = new THREE.PointLight(0xfff2d0, 0.25, 24);
    l.position.set(0, 7.5, z);
    g.add(l);
  }
  const grid = new THREE.GridHelper(120, 30, 0xaebbd0, 0xc6d0df);
  grid.position.y = -0.45;
  g.add(grid);
  return g;
}

export const buildModel = (type) => (type === 'tunnel' ? buildTunnel() : buildBridge());

/** 모델별 첫 화면 카메라: [방위, 고도, 거리, 중심] */
export const HOME = {
  bridge: [0.75, 1.18, 60, [0, 5, 0]],
  tunnel: [1.15, 1.25, 36, [0, 4, 0]],
};
