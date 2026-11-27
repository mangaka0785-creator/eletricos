import crypto from 'node:crypto';

// Default draftsman passcode hash (central-tecnica-edson::<passcode>) when DRAFTSMAN_CUSTOM_PASSCODE is not set
const DEFAULT_PASSCODE_SALT = 'central-tecnica-edson::';
const DEFAULT_PASSCODE_HASH = '9f752ad055d9d48acb6b9304b06ba29c52a6f5718e00c2b96153a17958e14bd1';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getSigningKey(): string {
  const secret =
    process.env.SESSION_SECRET?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.DRAFTSMAN_CUSTOM_PASSCODE?.trim() ||
    DEFAULT_PASSCODE_HASH;
  return sha256Hex(`central-tecnica-session-key::${secret}`);
}

export function verifyPasscode(candidate: string): boolean {
  const configured = process.env.DRAFTSMAN_CUSTOM_PASSCODE?.trim() ?? '';
  if (configured) {
    return constantTimeEqual(sha256Hex(candidate), sha256Hex(configured));
  }
  return constantTimeEqual(
    sha256Hex(`${DEFAULT_PASSCODE_SALT}${candidate}`),
    DEFAULT_PASSCODE_HASH
  );
}

/**
 * Issues a stateless HMAC-SHA256 signed session token valid across serverless invocations.
 */
export function issueStatelessSessionToken(nowMs: number = Date.now()): string {
  const exp = nowMs + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = `v1.${exp}.${nonce}`;
  const signature = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('hex');
  return `${payload}.${signature}`;
}

export function verifyStatelessSessionToken(token: string, nowMs: number = Date.now()): boolean {
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [version, expStr, nonce, sig] = parts;
  if (version !== 'v1' || !nonce || !sig) return false;

  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= nowMs) return false;

  const payload = `${version}.${expStr}.${nonce}`;
  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('hex');
  return constantTimeEqual(sig, expectedSig);
}

export function extractBearerToken(authHeader?: string | string[]): string | null {
  const header = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}
