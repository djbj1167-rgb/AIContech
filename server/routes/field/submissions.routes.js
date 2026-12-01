import { Router } from 'express';
import { createSubmission, fieldDetail, listForField } from '../../services/submissions.js';

export const submissionRoutes = Router();

submissionRoutes.get('/', (req, res) => {
  res.json({ submissions: listForField(req.user) });
});

/** 같은 clientRequestId로 다시 보내면 새 접수를 만들지 않고 기존 접수를 돌려준다(200). */
submissionRoutes.post('/', (req, res) => {
  const result = createSubmission(req.user, req.body ?? {});
  res.status(result.duplicate ? 200 : 201).json({ duplicate: result.duplicate, submission: fieldDetail(req.user, result.id) });
});

submissionRoutes.get('/:id', (req, res) => {
  res.json({ submission: fieldDetail(req.user, req.params.id) });
});
