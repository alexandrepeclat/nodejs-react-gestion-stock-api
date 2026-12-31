import { normalize, type TagColors } from '@stock/shared';
import { SidePanel } from './SidePanel';
import { tagColor, TagList } from './Tags';
import { Versions } from './Versions';

const PRESETS = ['#e5484d', '#f76b15', '#ffc53d', '#30a46c', '#12a594', '#0090ff', '#8e4ec6', '#8b8d98'];

interface Props {
  tags: string[];
  colors: TagColors;
  onChange: (colors: TagColors) => void;
  onClose: () => void;
}

export function SettingsPanel({ tags, colors, onChange, onClose }: Props) {
  function set(tag: string, color: string | null) {
    const next = { ...colors };
    if (color) next[normalize(tag)] = color;
    else delete next[normalize(tag)];
    onChange(next);
  }

  return (
    <SidePanel title="Réglages" onClose={onClose}>
      <h3>Couleurs des tags</h3>
      {tags.length === 0 && <p className="muted">Aucun tag pour le moment.</p>}
      {tags.map((tag) => {
        const current = tagColor(tag, colors);
        return (
          <div className="tag-setting" key={tag}>
            <span className="tag-name">
              <TagList tags={[tag]} colors={colors} />
            </span>
            {PRESETS.map((color) => (
              <button
                key={color}
                className={color === current ? 'swatch active' : 'swatch'}
                style={{ background: color }}
                aria-label={`${tag} en ${color}`}
                onClick={() => set(tag, color)}
              />
            ))}
            <input type="color" aria-label={`Autre couleur pour ${tag}`} value={current ?? '#888888'} onChange={(e) => set(tag, e.target.value)} />
            <button className="icon" title="Aucune couleur" aria-label={`Aucune couleur pour ${tag}`} disabled={!current} onClick={() => set(tag, null)}>
              ✕
            </button>
          </div>
        );
      })}
      <Versions />
    </SidePanel>
  );
}
