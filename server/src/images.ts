import { randomUUID } from 'node:crypto';
import { mkdir, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { Part } from '@stock/shared';
import { HttpError } from './errors.js';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_SIDE = 1600;
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'gif', 'tiff', 'heif']);
const IMAGE_REF = /images\/([0-9a-f-]{36}\.png)/g;
const ORPHAN_DELAY_MS = 24 * 60 * 60 * 1000;

export class Images {
  constructor(readonly dir: string) {}

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
  }

  /** Redresse, réduit et recompresse en PNG. Renvoie l'URL de l'image. */
  async save(input: Buffer): Promise<string> {
    let output: Buffer;
    try {
      const { format } = await sharp(input).metadata();
      if (!format || !ACCEPTED.has(format)) throw new Error(`format ${format}`);
      output = await sharp(input)
        .rotate()
        .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
        .png({ compressionLevel: 9, palette: true, quality: 90 })
        .toBuffer();
    } catch {
      throw new HttpError(400, 'Image illisible ou format non pris en charge');
    }
    const name = `${randomUUID()}.png`;
    await writeFile(path.join(this.dir, name), output);
    return `/images/${name}`;
  }

  /** Supprime les images qui étaient dans `before` et qu'aucune pièce ne cite plus. */
  async release(before: string, parts: Part[]): Promise<void> {
    const used = referenced(parts.map((p) => p.description));
    const gone = [...referenced([before])].filter((name) => !used.has(name));
    await Promise.all(gone.map((name) => this.delete(name)));
  }

  /** Supprime les uploads jamais enregistrés dans une fiche, après 24 h. */
  async purgeOrphans(parts: Part[], now = Date.now()): Promise<void> {
    const used = referenced(parts.map((p) => p.description));
    for (const name of await readdir(this.dir)) {
      if (!name.endsWith('.png') || used.has(name)) continue;
      const { mtimeMs } = await stat(path.join(this.dir, name));
      if (now - mtimeMs > ORPHAN_DELAY_MS) await this.delete(name);
    }
  }

  private async delete(name: string): Promise<void> {
    await unlink(path.join(this.dir, name)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') console.warn(`Image non supprimée : ${name}`, error.message);
    });
  }
}

function referenced(texts: string[]): Set<string> {
  return new Set(texts.flatMap((text) => Array.from(text.matchAll(IMAGE_REF), (m) => m[1]!)));
}
