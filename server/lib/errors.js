export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, code = 'bad_request', details) => new HttpError(400, code, message, details);
export const unauthorized = (message = '로그인이 필요합니다.') => new HttpError(401, 'unauthorized', message);
export const forbidden = (message = '권한이 없습니다.', code = 'forbidden') => new HttpError(403, code, message);
export const notFound = (message = '대상을 찾을 수 없습니다.') => new HttpError(404, 'not_found', message);
export const conflict = (message, code = 'conflict') => new HttpError(409, code, message);
export const tooMany = (message = '요청이 너무 많습니다. 잠시 후 다시 시도하세요.') => new HttpError(429, 'too_many_requests', message);
