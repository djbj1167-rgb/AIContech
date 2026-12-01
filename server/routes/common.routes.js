import { Router } from 'express';
import { config } from '../config/index.js';
import { MODELS } from '../config/models.js';
import { requireAuth } from '../middleware/auth.js';
import { providerInfo } from '../services/ai/index.js';
import { publicPolicy } from '../services/risk.js';
import { ANALYSIS_LABELS } from '../services/submissions.js';

export const commonRoutes = Router();

/** 두 화면이 함께 쓰는 정책·라벨 정보 */
commonRoutes.get('/config', requireAuth, (req, res) => {
  res.json({
    policy: publicPolicy(),
    types: config.training.types,
    levels: config.training.levels,
    analysisLabels: ANALYSIS_LABELS,
    models: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, { label: m.label, version: m.version }])),
    ai: { provider: providerInfo.name, model: providerInfo.model, isTest: providerInfo.isTest },
    limits: { submissionPhotos: config.limits.submissionPhotos, afterPhotos: config.limits.afterPhotos },
  });
});
