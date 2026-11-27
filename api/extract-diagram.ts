import {extractBearerToken, verifyStatelessSessionToken} from './_lib/auth.ts';
import {extractDiagramWithGemini} from './_lib/extractDiagram.ts';

interface VercelRequestLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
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

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({error: 'Método não permitido.'});
    return;
  }

  const token = extractBearerToken(req.headers?.authorization);
  if (!token || !verifyStatelessSessionToken(token)) {
    res.status(401).json({error: 'Sessão do desenhista expirada. Digite a senha novamente.'});
    return;
  }

  const body = parseBody(req.body);
  const result = await extractDiagramWithGemini({
    fileBase64: typeof body.fileBase64 === 'string' ? body.fileBase64 : '',
    mimeType: typeof body.mimeType === 'string' ? body.mimeType : '',
    qetXml: typeof body.qetXml === 'string' ? body.qetXml : '',
    fileName: typeof body.fileName === 'string' ? body.fileName : '',
  });

  if (!result.ok) {
    res.status(result.status).json({error: result.error});
    return;
  }

  res.status(200).json(result.data);
}
