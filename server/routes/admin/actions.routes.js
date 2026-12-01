import { Router } from 'express';
import { queryStrings } from '../../lib/http.js';
import { oneOf } from '../../lib/validate.js';
import { completeAction, listActions, startAction, updateAction } from '../../services/actions.js';
import { scopeSites } from '../../services/sites.js';
import { config } from '../../config/index.js';

export const actionRoutes = Router();

const GRADES = ['pending', ...config.policy.risk.bands.map((b) => b.key)];

actionRoutes.get('/', (req, res) => {
  const f = queryStrings(req.query, ['siteId', 'status', 'grade']);
  const status = oneOf(f.status || null, 'status', ['active', 'received', 'in_progress', 'completed', 'overdue'], { required: false });
  const grade = oneOf(f.grade || null, 'grade', GRADES, { required: false });
  res.json({ actions: listActions(scopeSites(req.user, f.siteId), { status, grade }) });
});

actionRoutes.patch('/:id', (req, res) => {
  res.json({ submission: updateAction(req.user, req.params.id, req.body ?? {}) });
});

actionRoutes.post('/:id/start', (req, res) => {
  res.json({ submission: startAction(req.user, req.params.id) });
});

actionRoutes.post('/:id/complete', (req, res) => {
  res.json({ submission: completeAction(req.user, req.params.id, req.body ?? {}) });
});
