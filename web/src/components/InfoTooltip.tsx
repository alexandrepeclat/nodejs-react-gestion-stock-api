import { useRef, useState, type CSSProperties } from 'react';
import type { Part } from '@stock/shared';

const markdownLinks = (markdown: string) =>
  Array.from(markdown.matchAll(/(?<!!)\[([^\]]*)\]\(<?(https?:\/\/[^\s>]+?)>?\)(?!\))/g), (m) => ({ label: m[1], url: m[2]! }));

function excerpt(markdown: string): string {
  const text = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 180 ? `${text.slice(0, 180)}…` : text;
}

export function InfoTooltip({ part, onOpen }: { part: Part; onOpen: () => void }) {
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const summary = excerpt(part.description);

  // Position fixe pour ne pas être coupée par le défilement du tableau.
  function show() {
    const rect = button.current!.getBoundingClientRect();
    const below = rect.top < window.innerHeight / 2;
    // Sous (ou sur) l'icône et vers la gauche, pour laisser libres les autres colonnes.
    setPosition({
      right: Math.min(window.innerWidth - rect.right, window.innerWidth - 308),
      ...(below ? { top: rect.bottom } : { bottom: window.innerHeight - rect.top }),
    });
  }
  const hide = () => setPosition(null);

  return (
    <span className="info" onMouseEnter={show} onMouseLeave={hide}>
      <button
        ref={button}
        className="info-button"
        aria-label={`Détails de ${part.name}`}
        onFocus={show}
        onBlur={hide}
        onClick={() => {
          hide();
          onOpen();
        }}
      >
        i
      </button>
      {position && (
        <span className="tooltip" role="tooltip" style={position}>
          <strong>{part.name}</strong>
          {part.reference && <span>Réf. {part.reference}</span>}
          {part.location && <span>Emplacement : {part.location}</span>}
          {part.tags.length > 0 && <span>Tags : {part.tags.join(', ')}</span>}
          {markdownLinks(part.description).map((link, i) => (
            <a key={i} href={link.url} target="_blank" rel="noreferrer">
              {link.label || link.url}
            </a>
          ))}
          <span className="muted">{summary || 'Pas de description'}</span>
        </span>
      )}
    </span>
  );
}
