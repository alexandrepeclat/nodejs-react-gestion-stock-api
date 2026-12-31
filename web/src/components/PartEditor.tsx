import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Part, PartInput, PartPatch } from '@stock/shared';
import { api } from '../api';
import { Markdown } from './Markdown';
import { SidePanel } from './SidePanel';

/** Les champs tels qu'ils sont saisis : tags et quantité restent du texte. */
type Draft = Omit<PartInput, 'tags' | 'quantity'> & { tags: string; quantity: string };

function toDraft(part: Part | null, category: string): Draft {
  return {
    name: part?.name ?? '',
    reference: part?.reference ?? '',
    category: part?.category ?? category,
    tags: part?.tags.join(', ') ?? '',
    quantity: String(part?.quantity ?? 0),
    location: part?.location ?? '',
    description: part?.description ?? '',
  };
}

function toInput(draft: Draft): PartInput {
  return {
    ...draft,
    tags: draft.tags.split(',').map((t) => t.trim()).filter(Boolean),
    quantity: Number(draft.quantity),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const NEW_CATEGORY = '__new__';

interface Props {
  part: Part | null;
  categories: string[];
  defaultCategory: string;
  onDirty: (dirty: boolean) => void;
  onSaved: (part: Part) => void;
  onClose: () => void;
}

export function PartEditor({ part, categories, defaultCategory, onDirty, onSaved, onClose }: Props) {
  const [baseline, setBaseline] = useState(() => toDraft(part, defaultCategory));
  const [draft, setDraft] = useState(baseline);
  const [newCategory, setNewCategory] = useState(false);
  const [preview, setPreview] = useState(() => localStorage.getItem('preview') === '1');
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const dirty = !same(draft, baseline);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  // La pièce a changé ailleurs (stock, nom, MCP) : les champs non touchés suivent.
  useEffect(() => {
    if (!part) return;
    const next = toDraft(part, defaultCategory);
    setDraft((current) => {
      const merged: Record<string, unknown> = { ...current };
      for (const key of Object.keys(next) as (keyof Draft)[]) {
        if (same(current[key], baseline[key])) merged[key] = next[key];
      }
      return merged as Draft;
    });
    setBaseline(next);
  }, [part?.updatedAt]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const input = toInput(draft);
      if (!part) return onSaved(await api.create(input));
      // Seuls les champs modifiés partent, pour ne rien écraser d'autre.
      const original = toInput(baseline);
      const patch = Object.fromEntries(
        Object.entries(input).filter(([key, value]) => !same(value, original[key as keyof PartInput])),
      ) as PartPatch;
      onSaved(await api.update(part.id, patch));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function addImages(files: File[]) {
    setError('');
    for (const file of files) {
      setUploading((n) => n + 1);
      try {
        const { url } = await api.upload(file);
        const alt = file.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '');
        const at = textarea.current?.selectionStart;
        setDraft((d) => {
          const position = at ?? d.description.length;
          const before = d.description.slice(0, position);
          // Ligne vide avant l'image, sinon elle serait absorbée par un tableau ou un titre.
          const gap = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
          const snippet = `${gap}![${alt}](${url})\n`;
          return { ...d, description: before + snippet + d.description.slice(position) };
        });
      } catch (e) {
        setError(`${file.name} : ${(e as Error).message}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  const images = (list: FileList) => Array.from(list).filter((f) => f.type.startsWith('image/'));

  return (
    <SidePanel title={part ? 'Modifier la fiche' : 'Nouvelle pièce'} wide={preview} onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Nom
          <input value={draft.name} onChange={(e) => set('name', e.target.value)} required maxLength={200} autoFocus={!part} />
        </label>
        <div className="row">
          <label>
            Référence
            <input value={draft.reference} onChange={(e) => set('reference', e.target.value)} maxLength={200} />
          </label>
          <label>
            Stock
            <input type="number" min={0} step={1} required value={draft.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </label>
        </div>
        <div className="row">
          <label>
            Catégorie
            {newCategory ? (
              <input
                value={draft.category}
                onChange={(e) => set('category', e.target.value)}
                placeholder="Nouvelle catégorie"
                required
                maxLength={100}
                autoFocus
              />
            ) : (
              <select
                value={draft.category}
                onChange={(e) => {
                  if (e.target.value === NEW_CATEGORY) {
                    setNewCategory(true);
                    set('category', '');
                  } else set('category', e.target.value);
                }}
              >
                {[...new Set([...categories, draft.category])].map((c) => (
                  <option key={c}>{c}</option>
                ))}
                <option value={NEW_CATEGORY}>+ Nouvelle catégorie…</option>
              </select>
            )}
          </label>
          <label>
            Emplacement
            <input value={draft.location} onChange={(e) => set('location', e.target.value)} placeholder="Tiroir, boîte…" maxLength={200} />
          </label>
        </div>
        <label>
          Tags (séparés par des virgules)
          <input value={draft.tags} onChange={(e) => set('tags', e.target.value)} />
        </label>

        <div className="toolbar">
          <span>Description (markdown)</span>
          <label className="button">
            Ajouter une image
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                void addImages(images(e.target.files!));
                e.target.value = '';
              }}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={preview}
              onChange={(e) => {
                setPreview(e.target.checked);
                localStorage.setItem('preview', e.target.checked ? '1' : '0');
              }}
            />
            Aperçu
          </label>
        </div>
        <div className={preview ? 'editor split' : 'editor'}>
          <textarea
            ref={textarea}
            aria-label="Description"
            value={draft.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Liens : [texte](https://…) ou adresse collée telle quelle. Images : glisser ou coller ici."
            onPaste={(e) => {
              const files = images(e.clipboardData.files);
              if (files.length === 0) return;
              e.preventDefault();
              void addImages(files);
            }}
            onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
            onDrop={(e) => {
              if (e.dataTransfer.files.length === 0) return;
              e.preventDefault();
              void addImages(images(e.dataTransfer.files));
            }}
          />
          {preview && <Markdown source={draft.description} />}
        </div>

        {uploading > 0 && <p className="muted">Envoi de l’image…</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={saving || uploading > 0 || (!!part && !dirty)}>
            Enregistrer
          </button>
        </div>
      </form>
    </SidePanel>
  );
}
