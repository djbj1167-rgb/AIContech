import { Router } from 'express';
import { requireRole } from '../../middleware/auth.js';
import { actionRoutes } from './actions.routes.js';
import { dashboardRoutes } from './dashboard.routes.js';
import { recordRoutes } from './records.routes.js';
import { registerRoutes } from './register.routes.js';
import { submissionRoutes } from './submissions.routes.js';

/** 관리자 전용 API (/api/admin/*). 작업자 계정은 호출할 수 없다. */
export const adminRoutes = Router();
adminRoutes.use(requireRole('admin'));
adminRoutes.use('/dashboard', dashboardRoutes);
adminRoutes.use('/submissions', submissionRoutes);
adminRoutes.use('/actions', actionRoutes);
adminRoutes.use('/register', registerRoutes);
adminRoutes.use('/records', recordRoutes);
