import { Router } from 'express';
import { partCreateSchema, partPatchSchema, searchParts, stockChangeSchema } from '@stock/shared';
import type { Images } from '../images.js';
import type { Store } from '../store.js';

export function partsRouter(store: Store, images: Images): Router {
  const router = Router();
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

  router.get('/', (req, res) => {
    const { q, category, tag } = req.query;
    res.json(searchParts(store.parts, { q: text(q), category: text(category), tag: text(tag) }));
  });

  router.get('/:id', (req, res) => {
    res.json(store.get(req.params.id));
  });

  router.post('/', async (req, res) => {
    res.status(201).json(await store.create(partCreateSchema.parse(req.body)));
  });

  router.patch('/:id', async (req, res) => {
    const patch = partPatchSchema.parse(req.body);
    const before = store.get(req.params.id).description;
    const part = await store.update(req.params.id, patch);
    if (patch.description !== undefined) await images.release(before, store.parts);
    res.json(part);
  });

  router.patch('/:id/stock', async (req, res) => {
    res.json(await store.changeStock(req.params.id, stockChangeSchema.parse(req.body)));
  });

  router.delete('/:id', async (req, res) => {
    const removed = await store.remove(req.params.id);
    await images.release(removed.description, store.parts);
    res.status(204).end();
  });

  return router;
}
