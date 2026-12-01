import { Router } from 'express';
import { requireRole } from '../../middleware/auth.js';
import { quizRoutes } from './quiz.routes.js';
import { submissionRoutes } from './submissions.routes.js';
import { trainingRoutes } from './training.routes.js';

/** 작업자 전용 API (/api/field/*). 관리자 계정은 호출할 수 없다. */
export const fieldRoutes = Router();
fieldRoutes.use(requireRole('field'));
fieldRoutes.use('/training', trainingRoutes);
fieldRoutes.use('/quiz', quizRoutes);
fieldRoutes.use('/submissions', submissionRoutes);
