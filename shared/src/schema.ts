import { z } from 'zod';

export const DEFAULT_CATEGORIES = ['Électronique', 'Aimants', 'Quincaillerie', 'Divers'];
export const MAX_QUANTITY = 1_000_000_000;

const quantity = z.number().int().min(0).max(MAX_QUANTITY);

/** Couleur de fond par tag (clé : tag normalisé). */
export const tagColorsSchema = z.record(z.string().max(50), z.string().regex(/^#[0-9a-f]{6}$/i, 'Couleur #rrggbb attendue'));
export const settingsSchema = z.strictObject({ tagColors: tagColorsSchema });

export const partFields = {
  name: z.string().trim().min(1, 'Le nom est obligatoire').max(200),
  reference: z.string().trim().max(200),
  category: z.string().trim().min(1).max(100),
  tags: z.array(z.string().trim().min(1).max(50)).max(50),
  quantity,
  location: z.string().trim().max(200),
  description: z.string().max(100_000),
};

export const partCreateSchema = z.strictObject({
  ...partFields,
  reference: partFields.reference.default(''),
  category: partFields.category.default('Divers'),
  tags: partFields.tags.default([]),
  quantity: partFields.quantity.default(0),
  location: partFields.location.default(''),
  description: partFields.description.default(''),
});

/** Sans valeurs par défaut : un champ absent ne doit pas être modifié. */
export const partPatchSchema = z.strictObject(partFields).partial();

export const stockChangeSchema = z.union(
  [
    z.strictObject({ quantity }),
    z.strictObject({ delta: z.number().int().min(-MAX_QUANTITY).max(MAX_QUANTITY) }),
  ],
  { error: 'Envoyer soit { quantity }, soit { delta } (entiers)' },
);

export const partSchema = z.object({
  ...partFields,
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const stockFileSchema = z.object({
  version: z.number().int().min(1),
  categories: z.array(z.string()),
  tagColors: tagColorsSchema.default({}),
  parts: z.array(partSchema),
});

export type TagColors = z.infer<typeof tagColorsSchema>;
export type Part = z.infer<typeof partSchema>;
export type PartInput = z.infer<typeof partCreateSchema>;
export type PartPatch = z.infer<typeof partPatchSchema>;
export type StockChange = z.infer<typeof stockChangeSchema>;
export type StockFile = z.infer<typeof stockFileSchema>;

/** Minuscules sans accents, pour comparer « Électronique » et « electronique ». */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export interface Search {
  q?: string;
  category?: string;
  tag?: string;
}

export function searchParts(parts: Part[], { q, category, tag }: Search): Part[] {
  const words = normalize(q ?? '').split(/\s+/).filter(Boolean);
  const wantedCategory = normalize(category ?? '');
  const wantedTag = normalize(tag ?? '');
  return parts
    .filter((part) => {
      if (wantedCategory && normalize(part.category) !== wantedCategory) return false;
      if (wantedTag && !part.tags.some((t) => normalize(t) === wantedTag)) return false;
      const haystack = normalize(
        [part.name, part.reference, part.category, ...part.tags, part.location, part.description].join('\n'),
      );
      return words.every((word) => haystack.includes(word));
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
}
