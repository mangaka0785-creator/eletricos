import {issueStatelessSessionToken, verifyPasscode} from '../_lib/auth.ts';

interface VercelRequestLike {
  method?: string;
  body?: unknown;
}

interface VercelResponseLike {
  status(code: number): VercelResponseLike;
  json(body: unknown): void;
}

function parseBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (body && typeof body === 'object') {
    return body as Record<string, unknown>;
  }
  return {};
}

export default function handler(req: VercelRequestLike, res: VercelResponseLike): void {
  if (req.method !== 'POST') {
    res.status(405).json({error: 'Método não permitido.'});
    return;
  }

  const body = parseBody(req.body);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || password.length > 128) {
    res.status(400).json({error: 'Informe a senha do desenhista.'});
    return;
  }

  if (!verifyPasscode(password)) {
    res.status(401).json({error: 'Senha incorreta. Tente novamente.'});
    return;
  }

  const token = issueStatelessSessionToken();
  res.status(200).json({ok: true, token});
}
