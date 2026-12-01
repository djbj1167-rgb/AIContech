import { bootApp } from '/shared/app-shell.js';

bootApp({
  title: '시설물 안전 점검',
  subtitle: '작업자',
  nav: [
    { key: 'learn', label: '안전 교육' },
    { key: 'quiz', label: '판정 퀴즈' },
    { key: 'report', label: '현장 제출' },
    { key: 'mine', label: '내 접수' },
  ],
  views: {
    learn: () => import('./learn.js'),
    quiz: () => import('./quiz.js'),
    report: () => import('./report.js'),
    mine: () => import('./mine.js'),
  },
});
