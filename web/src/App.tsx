import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalize, searchParts, type Part, type Search, type TagColors } from '@stock/shared';
import { api, setUnauthorizedHandler } from './api';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Login } from './components/Login';
import { PartEditor } from './components/PartEditor';
import { PartsTable } from './components/PartsTable';
import { PartView } from './components/PartView';
import { SearchBar } from './components/SearchBar';
import { SettingsIcon } from './components/Icons';
import { SettingsPanel } from './components/SettingsPanel';

/** `part: null` en édition = nouvelle pièce. */
type Panel =
  | { mode: 'view'; part: Part }
  | { mode: 'edit'; part: Part | null }
  | { mode: 'settings'; part: null }
  | null;

export function App() {
  const [parts, setParts] = useState<Part[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState<Required<Search>>({ q: '', category: '', tag: '' });
  const [panel, setPanel] = useState<Panel>(null);
  const [toDelete, setToDelete] = useState<Part | null>(null);
  const [discardFor, setDiscardFor] = useState<{ next: Panel } | null>(null);
  const [locked, setLocked] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const dirty = useRef(false);
  const revision = useRef(0);
  const [tagColors, setTagColors] = useState<TagColors>({});
  const colorSave = useRef(0);

  const reload = useCallback(async () => {
    const started = ++revision.current;
    try {
      const [list, { categories }, settings] = await Promise.all([api.parts(), api.categories(), api.settings()]);
      // Une réponse dépassée par une modification plus récente est ignorée.
      if (started !== revision.current) return;
      setParts(list);
      setCategories(categories);
      // Des couleurs pas encore envoyées priment sur celles du serveur.
      if (!colorSave.current) setTagColors(settings.tagColors);
      setLoaded(true);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setLocked(true));
    void reload();
    const refresh = () => document.visibilityState === 'visible' && void reload();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const warn = (e: BeforeUnloadEvent) => dirty.current && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('beforeunload', warn);
    };
  }, [reload]);

  /** Change le panel, en demandant confirmation si une fiche n'est pas enregistrée. */
  function openPanel(next: Panel) {
    if (panel?.mode === 'edit' && next?.mode === 'edit' && next.part?.id === panel.part?.id) return;
    if (dirty.current) setDiscardFor({ next });
    else setPanel(next);
  }

  const onDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);

  /** Affiche tout de suite, enregistre une fois le choix stabilisé. */
  function changeTagColors(colors: TagColors) {
    setTagColors(colors);
    window.clearTimeout(colorSave.current);
    colorSave.current = window.setTimeout(async () => {
      colorSave.current = 0;
      revision.current++;
      try {
        await api.saveSettings(colors);
        setError('');
      } catch (e) {
        setError((e as Error).message);
      }
    }, 400);
  }

  function replace(part: Part) {
    setParts((list) => list.map((p) => (p.id === part.id ? part : p)));
  }

  async function attempt(action: () => Promise<Part>): Promise<boolean> {
    try {
      revision.current++;
      replace(await action());
      setError('');
      return true;
    } catch (e) {
      // Recharger d'abord : l'affichage reprend l'état réel, puis on explique l'échec.
      await reload();
      setError((e as Error).message);
      return false;
    }
  }

  async function confirmDelete(part: Part) {
    setToDelete(null);
    try {
      await api.remove(part.id);
      if (panel?.part?.id === part.id) {
        dirty.current = false;
        setPanel(null);
      }
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const tags = useMemo(() => {
    const unique = new Map(parts.flatMap((p) => p.tags).map((t) => [normalize(t), t]));
    return [...unique.values()].sort((a, b) => a.localeCompare(b, 'fr'));
  }, [parts]);
  const visible = useMemo(() => searchParts(parts, search), [parts, search]);

  // Version à jour de la pièce ouverte, même si la recherche la masque.
  const current = panel?.part ? (parts.find((p) => p.id === panel.part!.id) ?? panel.part) : null;

  if (locked) {
    return (
      <Login
        onSuccess={() => {
          setLocked(false);
          void reload();
        }}
      />
    );
  }

  const close = () => openPanel(null);

  return (
    <div className="app">
      <main>
        <header className="topbar">
          <h1>Stock</h1>
          <SearchBar search={search} categories={categories} tags={tags} onChange={setSearch} />
          <button className="primary" onClick={() => openPanel({ mode: 'edit', part: null })}>
            + Nouvelle pièce
          </button>
          <button className="icon" title="Réglages" aria-label="Réglages" onClick={() => openPanel({ mode: 'settings', part: null })}>
            <SettingsIcon />
          </button>
        </header>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="table-wrap">
          <PartsTable
            parts={visible}
            categories={categories}
            tagColors={tagColors}
            selectedId={panel?.part?.id ?? null}
            onView={(part) => {
              // Cliquer la ligne en cours d'édition ne quitte pas la fiche.
              if (panel?.mode !== 'edit' || panel.part?.id !== part.id) openPanel({ mode: 'view', part });
            }}
            onEdit={(part) => openPanel({ mode: 'edit', part })}
            onDelete={setToDelete}
            onUpdate={async (id, patch) => {
              // Nouvelle catégorie éventuelle : la liste est rechargée.
              if ((await attempt(() => api.update(id, patch))) && patch.category) await reload();
            }}
            onQuantity={(id, quantity) => attempt(() => api.setQuantity(id, quantity))}
          />
          {loaded && visible.length === 0 && (
            <p className="muted nothing">{parts.length ? 'Aucune pièce ne correspond.' : 'Le stock est vide.'}</p>
          )}
        </div>
        <footer className="muted">
          {visible.length} / {parts.length} pièce(s)
        </footer>
      </main>

      {panel?.mode === 'view' && current && (
        <PartView part={current} tagColors={tagColors} onEdit={() => openPanel({ mode: 'edit', part: current })} onClose={close} />
      )}
      {panel?.mode === 'settings' && <SettingsPanel tags={tags} colors={tagColors} onChange={changeTagColors} onClose={close} />}
      {panel?.mode === 'edit' && (
        <PartEditor
          key={panel.part?.id ?? 'new'}
          part={current}
          categories={categories}
          defaultCategory={search.category || 'Divers'}
          onDirty={onDirty}
          onClose={close}
          onSaved={(part) => {
            dirty.current = false;
            setPanel({ mode: 'view', part });
            setParts((list) => [...list.filter((p) => p.id !== part.id), part]);
            void reload();
          }}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          title="Supprimer la pièce ?"
          message={`« ${toDelete.name} » et ses images seront définitivement supprimées.`}
          confirmLabel="Supprimer"
          onConfirm={() => void confirmDelete(toDelete)}
          onCancel={() => setToDelete(null)}
        />
      )}
      {discardFor && (
        <ConfirmDialog
          title="Abandonner les modifications ?"
          message="La fiche n’est pas enregistrée."
          confirmLabel="Abandonner"
          onConfirm={() => {
            dirty.current = false;
            setPanel(discardFor.next);
            setDiscardFor(null);
          }}
          onCancel={() => setDiscardFor(null)}
        />
      )}
    </div>
  );
}
