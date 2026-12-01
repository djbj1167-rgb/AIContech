import { Router } from 'express';
import { assertSiteAccess } from '../../middleware/auth.js';
import { queryStrings } from '../../lib/http.js';
import { dashboard } from '../../services/dashboard.js';

export const dashboardRoutes = Router();

dashboardRoutes.get('/', (req, res) => {
  const { siteId } = queryStrings(req.query, ['siteId']);
  if (siteId) assertSiteAccess(req.user, siteId);
  res.json(dashboard(req.user, siteId || null));
});
