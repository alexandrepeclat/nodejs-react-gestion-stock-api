import { useRef, useState, type ReactNode } from 'react';

interface Props {
  /** Valeur modifiable, sous forme de texte. */
  value: string;
  label: string;
  children: ReactNode;
  save: (value: string) => unknown;
  type?: 'text' | 'number';
  /** Avec des options, l'édition se fait par liste, avec saisie libre en dernier choix. */
  options?: string[];
  className?: string;
}

const OTHER = '__other__';

/** Cellule éditable au double-clic : Entrée ou sortie du champ valide, Échap annule. */
export function EditableCell({ value, label, children, save, type = 'text', options, className = '' }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [freeText, setFreeText] = useState(false);
  const cancelled = useRef(false);

  function start() {
    cancelled.current = false;
    setFreeText(false);
    setDraft(value);
  }

  function commit(next: string) {
    setDraft(null);
    if (!cancelled.current && next.trim() !== value) void save(next.trim());
  }

  function cancel() {
    cancelled.current = true;
    setDraft(null);
  }

  if (draft === null) {
    return (
      <td
        className={`editable ${className}`}
        tabIndex={0}
        aria-label={`${label} : ${value}`}
        title="Double-clic pour modifier"
        onDoubleClick={start}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === 'F2') && (e.preventDefault(), start())}
      >
        {children}
      </td>
    );
  }

  return (
    <td className={`editing ${className}`}>
      {options && !freeText ? (
        <select
          aria-label={label}
          value={draft}
          autoFocus
          onChange={(e) => {
            if (e.target.value === OTHER) {
              setFreeText(true);
              setDraft('');
            } else commit(e.target.value);
          }}
          // Le remplacement de la liste par le champ libre ne doit pas fermer l'édition.
          onBlur={(e) => e.target.value !== OTHER && setDraft((d) => (d === value ? null : d))}
          onKeyDown={(e) => e.key === 'Escape' && cancel()}
        >
          {[...new Set([...options, value])].map((option) => (
            <option key={option}>{option}</option>
          ))}
          <option value={OTHER}>+ Nouvelle…</option>
        </select>
      ) : (
        <input
          type={type}
          {...(type === 'number' && { min: 0, step: 1 })}
          aria-label={label}
          value={draft}
          autoFocus
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') cancel();
          }}
          onWheel={(e) => type === 'number' && e.currentTarget.blur()}
        />
      )}
    </td>
  );
}
