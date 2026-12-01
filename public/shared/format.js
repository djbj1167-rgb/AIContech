// 표시용 서식과 배지. 점수·등급·기한 판단은 서버가 하고, 여기서는 그대로 보여 주기만 한다.
import { cfg, levelColor, levelName } from './config.js';
import { h } from './dom.js';

const pad = (n) => String(n).padStart(2, '0');

export const fmtDateTime = (t) => {
  if (!t) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fmtShort = (t) => {
  if (!t) return '';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const ACTION_LABEL = { received: '접수', in_progress: '조치중', completed: '조치 완료' };
export const ANALYSIS_ICON = { pending: '…', running: '…', done: '', failed: '!', insufficient: '?' };

export const typeLabel = (t) => cfg.types[t] ?? t ?? '';
export const modelLabel = (m) => cfg.models[m]?.label ?? m;

export const levelBadge = (l) => h`<span class="badge lv${l}">${l}단계 ${levelName(l)}</span>`;
export const gradeBadge = (g, score) => (g ? h`<span class="badge" style="background:${g.color}">${g.label}${score != null ? ` ${score}점` : ''}</span>` : '');

const ANALYSIS_COLOR = { pending: '#64748b', running: '#0b74c9', done: '#16a34a', failed: '#dc2626', insufficient: '#b45309' };
export const analysisBadge = (status) => h`<span class="badge" style="background:${ANALYSIS_COLOR[status] ?? '#64748b'}">${cfg.analysisLabels[status] ?? status}</span>`;

export const testBadge = (isTest) => (isTest ? h`<span class="pill" style="background:#fef3c7;color:#92400e" title="실제 AI가 아닌 테스트 응답입니다">테스트 응답</span>` : '');

/** 조치 기한 표시. 서버가 계산한 overdue/daysLeft를 문구로 바꾼다. */
export function ddayInfo(a) {
  if (!a) return { text: '', color: '#475569' };
  if (a.status === 'completed') return a.completedLate ? { text: '지연 완료', color: '#b45309' } : { text: '기한 내 완료', color: '#16a34a' };
  if (!a.dueDate) return { text: '기한 미정', color: '#64748b' };
  if (a.overdue) return { text: `지연 ${Math.max(1, -a.daysLeft + 1)}일`, color: '#dc2626', late: true };
  if (a.daysLeft <= 1) return { text: '오늘 마감', color: '#dc2626' };
  return { text: `D-${a.daysLeft - 1}`, color: a.daysLeft <= 4 ? '#ea580c' : '#475569' };
}

export const fileSize = (n) => (n < 1024 ? `${n}B` : n < 1048576 ? `${(n / 1024).toFixed(0)}KB` : `${(n / 1048576).toFixed(1)}MB`);

export const levelStyle = (l) => `background:${levelColor(l)}`;
