import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import express, {type NextFunction, type Request, type Response} from 'express';
import {
  extractBearerToken,
  issueStatelessSessionToken,
  verifyPasscode,
  verifyStatelessSessionToken,
} from './api/_lib/auth.ts';
import {extractDiagramWithGemini} from './api/_lib/extractDiagram.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD =
  process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';

function requireAdminSession(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);
  if (!token || !verifyStatelessSessionToken(token)) {
    res.status(401).json({error: 'Sessão do desenhista expirada. Digite a senha novamente.'});
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '25mb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({status: 'ok'});
  });

  app.post('/api/admin/verify', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || password.length > 128) {
      res.status(400).json({error: 'Informe a senha do desenhista.'});
      return;
    }
    if (!verifyPasscode(password)) {
      res.status(401).json({error: 'Senha incorreta. Tente novamente.'});
      return;
    }
    const token = issueStatelessSessionToken();
    res.json({ok: true, token});
  });

  app.post('/api/extract-diagram', requireAdminSession, async (req: Request, res: Response) => {
    const result = await extractDiagramWithGemini({
      fileBase64: typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64 : '',
      mimeType: typeof req.body?.mimeType === 'string' ? req.body.mimeType : '',
      qetXml: typeof req.body?.qetXml === 'string' ? req.body.qetXml : '',
      fileName: typeof req.body?.fileName === 'string' ? req.body.fileName : '',
    });

    if (!result.ok) {
      res.status(result.status).json({error: result.error});
      return;
    }

    res.json(result.data);
  });

  const httpServer = http.createServer(app);

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  } else {
    // Behind reverse proxies (e.g. Cloud Run) or when DISABLE_HMR=true, Vite 8's middlewareMode
    // still injects /@vite/client which attempts a dead WebSocket to port 24678.
    // Keep all @vite/client exports (updateStyle, createHotContext, etc.) while using a no-op transport.
    process.env.DISABLE_HMR = 'true';
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: false,
        hmr: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patchedCode = result.code.replace(
          /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
          'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patchedCode);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Central Técnica rodando na porta ${PORT}`);
  });
}

startServer();
