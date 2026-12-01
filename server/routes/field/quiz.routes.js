import { Router } from 'express';
import { getAttemptResult, listAttempts, startAttempt, submitAttempt } from '../../services/quiz.js';

export const quizRoutes = Router();

quizRoutes.get('/attempts', (req, res) => {
  res.json({ attempts: listAttempts(req.user) });
});

quizRoutes.post('/attempts', (req, res) => {
  const type = typeof req.body?.type === 'string' ? req.body.type : undefined;
  const retakeOf = typeof req.body?.retakeOf === 'string' ? req.body.retakeOf : undefined;
  res.status(201).json(startAttempt(req.user, { type, retakeOf }));
});

quizRoutes.post('/attempts/:id/submit', (req, res) => {
  res.json(submitAttempt(req.user, req.params.id, req.body ?? {}));
});

quizRoutes.get('/attempts/:id', (req, res) => {
  res.json(getAttemptResult(req.user, req.params.id));
});
