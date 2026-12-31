import { Router } from 'express';
import { HttpError } from '../errors.js';

export interface Updater {
  url: string;
  token: string;
}

/**
 * Demande à Watchtower une mise à jour immédiate, sans attendre la fin (`async`) : ce processus est
 * arrêté pendant l'opération, qui serait annulée avec la requête si elle en dépendait.
 */
export function updateRouter({ url, token }: Updater): Router {
  const router = Router();
  const target = new URL(url);
  target.searchParams.set('async', 'true');

  router.post('/', async (_req, res) => {
    try {
      const response = await fetch(target, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status !== 202) throw new Error(`Watchtower a répondu ${response.status}`);
    } catch (error) {
      console.error(error);
      throw new HttpError(503, 'Mise à jour impossible (voir les logs)');
    }
    res.status(202).end();
  });

  return router;
}
