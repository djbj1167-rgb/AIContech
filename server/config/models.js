// 3D 모델별 부재 목록과 좌표 범위. 접수 위치를 서버에서 검증할 때 사용한다.
// 부재 이름은 public/shared/three/scenes.js의 userData.member 값과 같아야 한다.
export const MODELS = {
  bridge: {
    label: '교량',
    version: '1',
    elements: [
      '데크 슬래브', '거더 G1', '거더 G2', '거더 G3', '거더 G4',
      'P1 교각 캡', 'P2 교각 캡', 'P1 교각 기둥', 'P2 교각 기둥',
      'A1 교대', 'A2 교대', '난간·파라펫',
    ],
    bounds: { x: [-21, 21], y: [-0.5, 10], z: [-5, 5] },
  },
  tunnel: {
    label: '터널',
    version: '1',
    elements: ['1차 라이닝(숏크리트)', '2차 라이닝', '노면 슬래브', '배수구조물(측구)'],
    bounds: { x: [-6.5, 6.5], y: [-1, 10], z: [-21, 21] },
  },
};

export const MODEL_TYPES = Object.keys(MODELS);
