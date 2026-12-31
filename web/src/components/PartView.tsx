import type { Part, TagColors } from '@stock/shared';
import { TagList } from './Tags';
import { Markdown } from './Markdown';
import { SidePanel } from './SidePanel';

interface Props {
  part: Part;
  tagColors: TagColors;
  onEdit: () => void;
  onClose: () => void;
}

export function PartView({ part, tagColors, onEdit, onClose }: Props) {
  return (
    <SidePanel title={part.name} onClose={onClose} actions={<button onClick={onEdit}>Éditer</button>}>
      <dl>
        <dt>Référence</dt>
        <dd>{part.reference || '—'}</dd>
        <dt>Catégorie</dt>
        <dd>{part.category}</dd>
        <dt>Tags</dt>
        <dd>{part.tags.length ? <TagList tags={part.tags} colors={tagColors} /> : '—'}</dd>
        <dt>Stock</dt>
        <dd>{part.quantity}</dd>
        <dt>Emplacement</dt>
        <dd>{part.location || '—'}</dd>
      </dl>
      <hr />
      {part.description ? <Markdown source={part.description} /> : <p className="muted">Pas de description.</p>}
    </SidePanel>
  );
}
