import type { Search } from '@stock/shared';

interface Props {
  search: Required<Search>;
  categories: string[];
  tags: string[];
  onChange: (search: Required<Search>) => void;
}

export function SearchBar({ search, categories, tags, onChange }: Props) {
  return (
    <div className="search">
      <input
        type="search"
        placeholder="Mot-clé : nom, référence, tag, description…"
        value={search.q}
        onChange={(e) => onChange({ ...search, q: e.target.value })}
        autoFocus
      />
      <select aria-label="Catégorie" value={search.category} onChange={(e) => onChange({ ...search, category: e.target.value })}>
        <option value="">Toutes les catégories</option>
        {categories.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      <select aria-label="Tag" value={search.tag} onChange={(e) => onChange({ ...search, tag: e.target.value })}>
        <option value="">Tous les tags</option>
        {tags.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
    </div>
  );
}
