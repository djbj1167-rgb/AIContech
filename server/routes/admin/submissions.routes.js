import { Router } from 'express';
import { queryStrings } from '../../lib/http.js';
import { oneOf } from '../../lib/validate.js';
import { confirmStopWork, reanalyze, saveReview } from '../../services/reviews.js';
import { scopeSites } from '../../services/sites.js';
import { adminDetail, listForAdmin } from '../../services/submissions.js';

export const submissionRoutes = Router();

submissionRoutes.get('/', (req, res) => {
  const f = queryStrings(req.query, ['siteId', 'analysis', 'review', 'stop', 'q']);
  const filters = {
    analysis: oneOf(f.analysis || null, 'analysis', ['pending', 'running', 'done', 'failed', 'insufficient'], { required: false }),
    review: oneOf(f.review || null, 'review', ['pending', 'reviewed'], { required: false }),
    stop: oneOf(f.stop || null, 'stop', ['stopped', 'none'], { required: false }),
    q: f.q,
  };
  res.json({ submissions: listForAdmin(scopeSites(req.user, f.siteId), filters) });
});

submissionRoutes.get('/:id', (req, res) => {
  res.json({ submission: adminDetail(req.user, req.params.id) });
});

submissionRoutes.post('/:id/review', (req, res) => {
  res.json({ submission: saveReview(req.user, req.params.id, req.body ?? {}) });
});

submissionRoutes.post('/:id/reanalyze', (req, res) => {
  const r = reanalyze(req.user, req.params.id);
  res.status(r.queued ? 202 : 200).json(r);
});

/** 같은 접수에 중복 요청이 와도 작업 중지 기록은 한 건만 만들고 기존 기록을 돌려준다. */
submissionRoutes.post('/:id/stop-work', (req, res) => {
  const r = confirmStopWork(req.user, req.params.id, req.body ?? {});
  res.status(r.duplicate ? 200 : 201).json(r);
});
