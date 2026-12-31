import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler } from 'express';

const COOKIE = 'stock_session';
const digest = (value: string) => createHash('sha256').update(value).digest();

/** Sans `token`, tout est ouvert. */
export function createAuth(token: string | undefined) {
  const expected = token ? digest(token) : undefined;
  const session = token ? digest(`session:${token}`).toString('hex') : '';
  const matches = (value: string) => !!expected && timingSafeEqual(digest(value), expected);

  function isAuthenticated(req: Request): boolean {
    if (!expected) return true;
    const header = req.headers.authorization ?? '';
    if (header.startsWith('Bearer ') && matches(header.slice(7))) return true;
    return (req.headers.cookie ?? '').split(';').some((c) => c.trim() === `${COOKIE}=${session}`);
  }

  const required: RequestHandler = (req, res, next) => {
    if (isAuthenticated(req)) return next();
    res.status(401).json({ error: 'Token manquant ou invalide' });
  };

  return {
    enabled: !!expected,
    isAuthenticated,
    required,
    matches,
    cookie: () => `${COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000`,
  };
}

export type Auth = ReturnType<typeof createAuth>;
