import { badRequest } from './errors.js';

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
export const ATTACHMENT_MIMES = [...IMAGE_MIMES, 'application/pdf'];
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

export const extOf = (mime) => EXT[mime] || 'bin';

/** 파일 앞부분(magic bytes)으로 실제 형식을 판별한다. 클라이언트가 보낸 Content-Type은 믿지 않는다. */
export function sniffMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

/** data URL 형식의 이미지를 디코드하고 형식·크기를 검증한다. */
export function decodeImageDataUrl(value, maxBytes, label = '사진') {
  if (typeof value !== 'string') throw badRequest(`${label} 데이터가 올바르지 않습니다.`, 'invalid_photo');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(value);
  if (!m) throw badRequest(`${label}은 JPEG, PNG, WebP만 올릴 수 있습니다.`, 'invalid_photo');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length) throw badRequest(`${label}이 비어 있습니다.`, 'invalid_photo');
  if (buf.length > maxBytes) throw badRequest(`${label} 한 장은 ${Math.round(maxBytes / 1048576)}MB 이하여야 합니다.`, 'photo_too_large');
  const real = sniffMime(buf);
  if (!real || !IMAGE_MIMES.includes(real)) throw badRequest(`${label}의 파일 형식이 올바르지 않습니다.`, 'invalid_photo');
  return { buf, mime: real };
}

export function cleanFilename(name, fallback = 'file') {
  const base = String(name ?? '').split(/[\\/]/).pop() || '';
  // eslint-disable-next-line no-control-regex
  const s = base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').trim().slice(0, 120);
  return s || fallback;
}
