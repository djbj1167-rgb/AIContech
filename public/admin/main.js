import { bootApp } from '/shared/app-shell.js';

bootApp({
  title: '시설물 안전 점검',
  subtitle: '관리자',
  siteSelector: true,
  nav: [
    { key: 'dashboard', label: '현장 현황' },
    { key: 'records', label: '안전 자료' },
    { key: 'reviews', label: 'AI 판정 검토' },
    { key: 'actions', label: '조치 관리' },
    { key: 'register', label: '위험성 평가표' },
  ],
  views: {
    dashboard: () => import('./dashboard.js'),
    records: () => import('./records/index.js'),
    reviews: () => import('./reviews.js'),
    actions: () => import('./actions.js'),
    register: () => import('./register.js'),
  },
});
