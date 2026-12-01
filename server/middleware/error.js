import { HttpError } from '../lib/errors.js';

export function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: { code: 'not_found', message: '요청한 API를 찾을 수 없습니다.' } });
  }
  res.status(404).type('text/plain; charset=utf-8').send('페이지를 찾을 수 없습니다.');
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err?.code === 'ENOENT' && !req.path.startsWith('/api/')) return notFoundHandler(req, res, next);
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'payload_too_large', message: '요청 크기가 너무 큽니다. 사진 수나 크기를 줄여 주세요.' } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'bad_json', message: '요청 본문을 해석할 수 없습니다.' } });
  }
  console.error(`[error] ${req.method} ${req.path}`, err);
  res.status(500).json({ error: { code: 'internal', message: '서버 오류가 발생했습니다.' } });
}
