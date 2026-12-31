import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_CATEGORIES,
  normalize,
  stockFileSchema,
  type Part,
  type PartInput,
  type PartPatch,
  type StockChange,
  type StockFile,
  type TagColors,
  MAX_QUANTITY,
} from '@stock/shared';
import { HttpError } from './errors.js';
import { DATA_VERSION, migrate } from './migrations/index.js';

export class Store {
  private data: StockFile = { version: DATA_VERSION, categories: [...DEFAULT_CATEGORIES], tagColors: {}, parts: [] };
  private queue: Promise<unknown> = Promise.resolve();
  private readonly file: string;

  constructor(private readonly dataDir: string) {
    this.file = path.join(dataDir, 'stock.json');
  }

  /**
   * Un fichier absent donne un stock vide ; un fichier illisible ou plus récent que le code lève une
   * erreur sans être touché. Un fichier plus ancien est sauvegardé puis migré.
   */
  async load(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    let raw: string;
    try {
      raw = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }

    const invalid = (cause: unknown) =>
      new Error(`Fichier de stock invalide : ${this.file} (copie précédente : ${this.file}.bak)`, { cause });
    let json: { version: number };
    try {
      json = JSON.parse(raw);
      if (!Number.isInteger(json.version) || json.version < 1) throw new Error('Numéro de version absent ou incorrect');
    } catch (error) {
      throw invalid(error);
    }

    const from = json.version;
    if (from > DATA_VERSION) {
      throw new Error(
        `${this.file} est en version ${from}, ce code ne connaît que la version ${DATA_VERSION} : mettre l'application à jour`,
      );
    }
    try {
      migrate(json);
      this.data = stockFileSchema.parse(json);
    } catch (error) {
      throw invalid(error);
    }
    if (from === DATA_VERSION) return;

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = path.join(this.dataDir, `stock.v${from}-${stamp}.bak.json`);
    await copyFile(this.file, backup);
    await this.save(this.data);
    console.log(`Données migrées de la version ${from} à ${DATA_VERSION} (copie : ${backup})`);
  }

  get parts(): Part[] {
    return this.data.parts;
  }

  get categories(): string[] {
    return this.data.categories;
  }

  get(id: string): Part {
    return find(this.data, id);
  }

  get tagColors(): TagColors {
    return this.data.tagColors;
  }

  setTagColors(colors: TagColors): Promise<TagColors> {
    return this.mutate((data) => {
      data.tagColors = Object.fromEntries(Object.entries(colors).map(([tag, color]) => [normalize(tag), color]));
      return data.tagColors;
    });
  }

  create(input: PartInput): Promise<Part> {
    return this.mutate((data) => {
      const now = new Date().toISOString();
      const part: Part = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
      tidy(data, part);
      data.parts.push(part);
      return part;
    });
  }

  update(id: string, patch: PartPatch): Promise<Part> {
    return this.mutate((data) => {
      const part = find(data, id);
      Object.assign(part, patch, { updatedAt: new Date().toISOString() });
      tidy(data, part);
      return part;
    });
  }

  changeStock(id: string, change: StockChange): Promise<Part> {
    return this.mutate((data) => {
      const part = find(data, id);
      const next = 'delta' in change ? part.quantity + change.delta : change.quantity;
      if (next < 0) throw new HttpError(400, `Stock insuffisant : ${part.quantity} disponible(s)`);
      if (next > MAX_QUANTITY) throw new HttpError(400, 'Quantité trop grande');
      part.quantity = next;
      part.updatedAt = new Date().toISOString();
      return part;
    });
  }

  remove(id: string): Promise<Part> {
    return this.mutate((data) => {
      const part = find(data, id);
      data.parts = data.parts.filter((p) => p.id !== id);
      tidy(data);
      return part;
    });
  }

  /** Les écritures passent une à une ; la mémoire n'est mise à jour qu'après écriture réussie. */
  private mutate<T>(change: (data: StockFile) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const next = structuredClone(this.data);
      const result = change(next);
      await this.save(next);
      this.data = next;
      return structuredClone(result);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async save(data: StockFile): Promise<void> {
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await copyFile(this.file, `${this.file}.bak`).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
    await rename(tmp, this.file);
  }
}

function find(data: StockFile, id: string): Part {
  const part = data.parts.find((p) => p.id === id);
  if (!part) throw new HttpError(404, 'Pièce introuvable');
  return part;
}

/** Réutilise la graphie existante des catégories, dédoublonne les tags, retire les catégories inutilisées. */
function tidy(data: StockFile, part?: Part): void {
  if (part) {
    const same = data.categories.find((c) => normalize(c) === normalize(part.category));
    if (same) part.category = same;
    else data.categories.push(part.category);
    part.tags = [...new Map(part.tags.map((t) => [normalize(t), t])).values()];
  }
  const used = new Set(data.parts.map((p) => p.category));
  if (part) used.add(part.category);
  data.categories = data.categories.filter((c) => DEFAULT_CATEGORIES.includes(c) || used.has(c));
}
