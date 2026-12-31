import type { CSSProperties } from 'react';
import { normalize, type TagColors } from '@stock/shared';

export function tagColor(tag: string, colors: TagColors): string | undefined {
  const key = normalize(tag);
  return Object.hasOwn(colors, key) ? colors[key] : undefined;
}

/** Texte noir ou blanc selon la luminosité du fond. */
function tagStyle(color: string | undefined): CSSProperties | undefined {
  if (!color) return undefined;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const light = 0.299 * r! + 0.587 * g! + 0.114 * b! > 150;
  return { background: color, borderColor: color, color: light ? '#111' : '#fff' };
}

export function TagList({ tags, colors }: { tags: string[]; colors: TagColors }) {
  return tags.map((tag) => (
    <span key={tag} className="tag" style={tagStyle(tagColor(tag, colors))}>
      {tag}
    </span>
  ));
}
