// 서버가 내려주는 정책·라벨. 앱 시작 시 한 번 읽고, 이후 동기적으로 참조한다.
import { get } from './api.js';

export const cfg = {
  policy: null,
  types: {},
  levels: {},
  analysisLabels: {},
  models: {},
  ai: { provider: '', model: '', isTest: false },
  limits: { submissionPhotos: 6, afterPhotos: 6 },
  user: null,
  sites: [],
};

export async function loadConfig() {
  const [c, me] = await Promise.all([get('/api/common/config'), get('/api/auth/me')]);
  Object.assign(cfg, c, { user: me.user, sites: me.sites });
  return cfg;
}

export const TYPE_KEYS = () => Object.keys(cfg.types);
export const levelColor = (l) => cfg.levels[l]?.color ?? '#94a3b8';
export const levelName = (l) => cfg.levels[l]?.name ?? '';
export const siteName = (id) => cfg.sites.find((s) => s.id === id)?.name ?? id;
