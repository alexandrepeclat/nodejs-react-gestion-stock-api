import { Router } from 'express';
import type { Auth } from '../auth.js';
import { HttpError } from '../errors.js';

export function sessionRouter(auth: Auth): Router {
  const router = Router();

  router.get('/', (req, res) => {
    res.json({ authRequired: auth.enabled, authenticated: auth.isAuthenticated(req) });
  });

  router.post('/', (req, res) => {
    const token: unknown = req.body?.token;
    if (typeof token !== 'string' || !auth.matches(token)) throw new HttpError(401, 'Token invalide');
    res.setHeader('Set-Cookie', auth.cookie()).status(204).end();
  });

  return router;
}
