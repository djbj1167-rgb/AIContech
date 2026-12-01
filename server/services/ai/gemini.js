// Google Gemini REST(generateContent) 호출. 외부 SDK 없이 fetch만 사용한다.
// 키는 서버 환경 변수에만 있고 브라우저로 나가지 않는다.
import { config } from '../../config/index.js';

export class AiError extends Error {
  constructor(code, message, { retryable = false } = {}) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

const redact = (s) => String(s ?? '').replaceAll(config.ai.gemini.apiKey || '\u0000', '[key]').slice(0, 400);

/**
 * @param {{ system: string, prompt: string, schema: object, images: {mime: string, data: Buffer}[] }} req
 * @returns {Promise<{ output: unknown, raw: string, model: string }>}
 */
export async function generateJson({ system, prompt, schema, images }) {
  const { apiKey, model, baseUrl, timeoutMs } = config.ai.gemini;
  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{
      role: 'user',
      parts: [
        { text: prompt },
        ...images.map((im) => ({ inlineData: { mimeType: im.mime, data: im.data.toString('base64') } })),
      ],
    }],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: schema },
  };

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const timeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw new AiError(timeout ? 'timeout' : 'network', timeout ? 'AI 응답 시간이 초과되었습니다.' : `AI 서버에 연결하지 못했습니다. ${redact(e?.cause?.code || e?.message)}`, { retryable: true });
  }

  const text = await res.text();
  if (!res.ok) {
    let apiMsg = '';
    try { apiMsg = JSON.parse(text)?.error?.message || ''; } catch { /* 본문이 JSON이 아님 */ }
    const retryable = res.status === 429 || res.status >= 500;
    const code = res.status === 429 ? 'rate_limited' : res.status === 401 || res.status === 403 ? 'auth' : res.status >= 500 ? 'upstream' : 'bad_request';
    throw new AiError(code, `Gemini 오류(${res.status}) ${redact(apiMsg)}`.trim(), { retryable });
  }

  let data;
  try { data = JSON.parse(text); } catch { throw new AiError('invalid_response', 'Gemini 응답이 JSON이 아닙니다.', { retryable: true }); }

  if (data.promptFeedback?.blockReason) {
    throw new AiError('blocked', `요청이 차단되었습니다(${data.promptFeedback.blockReason}).`);
  }
  const cand = data.candidates?.[0];
  const part = cand?.content?.parts?.find((p) => typeof p.text === 'string');
  if (!part) {
    throw new AiError('empty_response', `Gemini가 결과를 돌려주지 않았습니다(${cand?.finishReason || '사유 없음'}).`, { retryable: true });
  }
  let output;
  try { output = JSON.parse(part.text); } catch { throw new AiError('invalid_response', 'Gemini 결과가 올바른 JSON이 아닙니다.', { retryable: true }); }
  return { output, raw: part.text, model: data.modelVersion || model };
}
