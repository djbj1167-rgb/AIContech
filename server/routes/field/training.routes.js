import { Router } from 'express';
import { trainingPayload } from '../../services/quiz.js';

export const trainingRoutes = Router();

trainingRoutes.get('/', (req, res) => {
  res.json(trainingPayload());
});
