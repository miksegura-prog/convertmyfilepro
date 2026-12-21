/** Private, opt-in support reports. No conversion input is accessed. */
export interface FeedbackEnv {
  BREVO_API_KEY?: string;
  FEEDBACK_RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  FEEDBACK_TOTAL_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}
const SUPPORT = 'info@convertmyfilepro.com';
const MAX_IMAGE = 1536 * 1024;
const MAX_BODY = Math.ceil(MAX_IMAGE / 3) * 4 + 16000;
const response = (status: number, error?: string) => new Response(
  JSON.stringify(error ? { error } : { success: true }),
  { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
);

async function readBounded(request: Request): Promise<unknown> {
  const size = request.headers.get('Content-Length');
  if (size && Number(size) > MAX_BODY) throw new RangeError();
  if (!request.body) throw new Error();
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0, text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BODY) { await reader.cancel(); throw new RangeError(); }
      text += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(text + decoder.decode());
}

function imageAttachment(value: unknown): { name: string; content: string } | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') throw new Error();
  const { mime, content } = value as Record<string, unknown>;
  if ((mime !== 'image/png' && mime !== 'image/jpeg') || typeof content !== 'string' ||
      content.length > Math.ceil(MAX_IMAGE / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) throw new Error();
  const raw = atob(content);
  if (raw.length > MAX_IMAGE) throw new Error();
  // Check signatures, don't trust the input filename or extension.
  const png = raw.startsWith('\x89PNG\r\n\x1a\n');
  const jpeg = raw.startsWith('\xff\xd8\xff') && raw.endsWith('\xff\xd9');
  if ((mime === 'image/png' && !png) || (mime === 'image/jpeg' && !jpeg)) throw new Error();
  return { name: mime === 'image/png' ? 'screenshot.png' : 'screenshot.jpg', content };
}

export async function handleFeedback(request: Request, env: FeedbackEnv): Promise<Response> {
  if (request.method !== 'POST') return response(405, 'method');
  if (request.headers.get('Origin') !== new URL(request.url).origin) return response(403, 'origin');
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return response(415, 'content');
  if (!env.BREVO_API_KEY || !env.FEEDBACK_RATE_LIMIT || !env.FEEDBACK_TOTAL_LIMIT) return response(503, 'unavailable');
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const perIp = await env.FEEDBACK_RATE_LIMIT.limit({ key: ip });
    if (!perIp.success) return response(429, 'rate');
  } catch { return response(503, 'unavailable'); }
  let payload: Record<string, unknown>;
  try {
    const body = await readBounded(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return response(400, 'invalid');
    payload = body as Record<string, unknown>;
  } catch (error) { return response(error instanceof RangeError ? 413 : 400, 'invalid'); }
  const { message, email, page, language, consent, screenshot, marketingConsent } = payload;
  if (consent !== true || typeof message !== 'string' || message.trim().length < 5 || message.length > 2000 ||
      typeof page !== 'string' || !/^\/[a-zA-Z0-9/_-]{0,180}$/.test(page) ||
      (language !== 'es' && language !== 'en') ||
      (typeof email !== 'string' || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) ||
      (marketingConsent !== undefined && typeof marketingConsent !== 'boolean')) {
    return response(400, 'invalid');
  }
  let attachment: ReturnType<typeof imageAttachment>;
  try { attachment = imageAttachment(screenshot); }
  catch { return response(400, 'image'); }
  try {
    if (!(await env.FEEDBACK_TOTAL_LIMIT.limit({ key: 'reports' })).success) return response(429, 'rate');
    // An optional affirmative choice is recorded in the support email only.
    // The address is unverified: never automatically add it to a marketing list.
    const marketing = marketingConsent === true
      ? 'YES (unverified address; confirm ownership before any subscription)'
      : 'NO (not an opt-in)';
    const result = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'ConvertMyFilePro', email: SUPPORT },
        to: [{ email: SUPPORT }],
        subject: '[ConvertMyFilePro] New bug report',
        textContent: ['Tool: ' + page, 'Language: ' + language, 'Reply email: ' + email,
          'Tramasonic marketing permission: ' + marketing,
          'Recorded at (UTC): ' + new Date().toISOString(),
          'Consent wording: tramasonic-marketing-v1; scope: email news and offers about Tramasonic digital products and services; optional; withdraw via ' + SUPPORT,
          '', message.trim()].join('\n'),
        replyTo: { email },
        ...(attachment ? { attachment: [attachment] } : {}),
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!result.ok) {
      // Only status, never the user's report, screenshot, email or credentials.
      console.warn('Feedback delivery failed', result.status);
      return response(502, 'delivery');
    }
    return response(200);
  } catch { return response(502, 'delivery'); }
}
