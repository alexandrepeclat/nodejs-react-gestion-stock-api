import { Router } from 'express';
import multer from 'multer';
import { HttpError } from '../errors.js';
import { MAX_UPLOAD_BYTES, type Images } from '../images.js';

export function imagesRouter(images: Images): Router {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

  router.post('/', upload.single('image'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Champ « image » manquant');
    res.status(201).json({ url: await images.save(req.file.buffer) });
  });

  return router;
}
