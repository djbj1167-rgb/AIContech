import { Router } from 'express';
import { queryStrings } from '../../lib/http.js';
import { buildRegister, registerCsv, REGISTER_TITLE } from '../../services/register.js';
import { scopeSites } from '../../services/sites.js';
import { dateKey } from '../../lib/time.js';

export const registerRoutes = Router();

registerRoutes.get('/', (req, res) => {
  const { siteId } = queryStrings(req.query, ['siteId']);
  res.json(buildRegister(scopeSites(req.user, siteId)));
});

registerRoutes.get('/export.csv', (req, res) => {
  const { siteId } = queryStrings(req.query, ['siteId']);
  const csv = registerCsv(scopeSites(req.user, siteId));
  const name = `${REGISTER_TITLE}_${dateKey()}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(csv);
});
