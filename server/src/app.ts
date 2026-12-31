import express, { type ErrorRequestHandler } from 'express';
import multer from 'multer';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { normalize, settingsSchema } from '@stock/shared';
import { createAuth } from './auth.js';
import { HttpError } from './errors.js';
import { Images } from './images.js';
import { latestBuild } from './latest.js';
import { mcpHandler, type ApiTarget } from './mcp.js';
import { imagesRouter } from './routes/images.js';
import { partsRouter } from './routes/parts.js';
import { sessionRouter } from './routes/session.js';
import { updateRouter, type Updater } from './routes/update.js';
import { DATA_VERSION } from './migrations/index.js';
import { Store } from './store.js';

// Même chemin relatif depuis src/ et dist/.
const { version: appVersion } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

export interface AppOptions {
  dataDir: string;
  token?: string;
  webDir?: string;
  apiUrl: () => string;
  updater?: Updater;
  /** Dépôt de l'image sur ghcr.io, pour connaître la dernière version publiée. */
  image?: string;
}

export async function createApp({ dataDir, token, webDir, apiUrl, updater, image }: AppOptions) {
  const store = new Store(dataDir);
  const images = new Images(path.join(dataDir, 'images'));
  await store.load();
  await images.init();
  await images.purgeOrphans(store.parts);

  const auth = createAuth(token);
  const api: ApiTarget = { url: apiUrl, token };
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api/session', express.json({ limit: '10kb' }), sessionRouter(auth));

  app.use(['/api', '/images', '/mcp'], auth.required);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/parts', partsRouter(store, images));
  app.use('/api/images', imagesRouter(images));
  app.get('/api/categories', (_req, res) => {
    const tags = new Map(store.parts.flatMap((p) => p.tags).map((t) => [normalize(t), t]));
    res.json({ categories: store.categories, tags: [...tags.values()].sort((a, b) => a.localeCompare(b, 'fr')) });
  });

  app.get('/api/version', (_req, res) => {
    // Renseignés dans l'image construite par le CI, absents sinon.
    const { COMMIT, COMMIT_DATE } = process.env;
    res.json({ app: appVersion, data: DATA_VERSION, commit: COMMIT || null, commitDate: COMMIT_DATE || null, canUpdate: Boolean(updater) });
  });

  app.get('/api/version/latest', async (_req, res) => {
    const latest = image
      ? await latestBuild(image).catch((error) => {
          console.error(error);
          return null;
        })
      : null;
    res.json(latest);
  });
  if (updater) app.use('/api/update', updateRouter(updater));

  app.get('/api/settings', (_req, res) => {
    res.json({ tagColors: store.tagColors });
  });
  app.put('/api/settings', async (req, res) => {
    res.json({ tagColors: await store.setTagColors(settingsSchema.parse(req.body).tagColors) });
  });

  app.post('/mcp', mcpHandler(api));
  app.all('/mcp', (_req, res) => {
    res.status(405).set('Allow', 'POST').json({ error: 'Méthode non autorisée' });
  });

  app.use('/images', express.static(images.dir, { immutable: true, maxAge: '1y' }));
  app.use(['/api', '/images'], () => {
    throw new HttpError(404, 'Ressource introuvable');
  });
  if (webDir) app.use(express.static(webDir));

  app.use(errorHandler);
  return app;
}

const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof z.ZodError) {
    const message = error.issues.map((i) => (i.path.length ? `${i.path.join('.')} : ` : '') + i.message).join(' ; ');
    res.status(400).json({ error: message });
  } else if (error instanceof multer.MulterError) {
    res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: error.message });
  } else {
    // Les erreurs d'Express (JSON mal formé, corps trop gros) portent déjà un statut 4xx.
    const status: number = error.status ?? 500;
    if (status >= 500) console.error(error);
    res.status(status).json({ error: status >= 500 ? 'Erreur interne' : error.message });
  }
};
