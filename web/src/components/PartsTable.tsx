import { useEffect, useRef, type MouseEvent } from 'react';
import { MAX_QUANTITY, type Part, type PartPatch, type TagColors } from '@stock/shared';
import { EditableCell } from './EditableCell';
import { DeleteIcon, EditIcon } from './Icons';
import { InfoTooltip } from './InfoTooltip';
import { TagList } from './Tags';

interface Props {
  parts: Part[];
  categories: string[];
  tagColors: TagColors;
  selectedId: string | null;
  onView: (part: Part) => void;
  onEdit: (part: Part) => void;
  onDelete: (part: Part) => void;
  onUpdate: (id: string, patch: PartPatch) => unknown;
  onQuantity: (id: string, quantity: number) => unknown;
}

/** Délai laissé au second clic d'un double-clic avant d'ouvrir le panel. */
const CLICK_DELAY_MS = 300;

export function PartsTable({ parts, categories, tagColors, selectedId, onView, onEdit, onDelete, onUpdate, onQuantity }: Props) {
  const clickTimer = useRef(0);
  const cancelClick = () => window.clearTimeout(clickTimer.current);
  useEffect(() => cancelClick, []);

  // Ouvrir le panel tout de suite décalerait la cellule sous le curseur pendant un double-clic.
  function rowClick(event: MouseEvent, part: Part) {
    cancelClick();
    const target = event.target as HTMLElement;
    if (event.detail > 1 || target.closest('button, a, input, select, .tooltip, td.editing')) return;
    clickTimer.current = window.setTimeout(() => onView(part), CLICK_DELAY_MS);
  }

  function setQuantity(part: Part, text: string) {
    const quantity = Number(text);
    // Saisie vide ou invalide : la valeur enregistrée reste.
    if (text && Number.isInteger(quantity) && quantity >= 0 && quantity <= MAX_QUANTITY) onQuantity(part.id, quantity);
  }

  return (
    <table>
      <thead>
        <tr>
          <th>Nom</th>
          <th>Référence</th>
          <th>Catégorie</th>
          <th>Tags</th>
          <th className="number">Stock</th>
          <th aria-label="Actions" />
        </tr>
      </thead>
      <tbody onDoubleClick={cancelClick}>
        {parts.map((part) => (
          <tr
            key={part.id}
            className={[part.id === selectedId && 'selected', part.quantity === 0 && 'empty'].filter(Boolean).join(' ')}
            onClick={(e) => rowClick(e, part)}
          >
            <EditableCell
              className="name-cell"
              label="Nom"
              value={part.name}
              save={(name) => name && onUpdate(part.id, { name })}
            >
              <span className="name">
                <span>{part.name}</span>
                <InfoTooltip
                  part={part}
                  onOpen={() => {
                    cancelClick();
                    onView(part);
                  }}
                />
              </span>
            </EditableCell>
            <EditableCell label="Référence" value={part.reference} save={(reference) => onUpdate(part.id, { reference })}>
              {part.reference}
            </EditableCell>
            <EditableCell
              label="Catégorie"
              value={part.category}
              options={categories}
              save={(category) => category && onUpdate(part.id, { category })}
            >
              {part.category}
            </EditableCell>
            <EditableCell
              label="Tags"
              value={part.tags.join(', ')}
              save={(text) => onUpdate(part.id, { tags: text.split(',').map((t) => t.trim()).filter(Boolean) })}
            >
              <TagList tags={part.tags} colors={tagColors} />
            </EditableCell>
            <EditableCell
              className="number stock"
              label="Stock"
              type="number"
              value={String(part.quantity)}
              save={(text) => setQuantity(part, text)}
            >
              {part.quantity}
            </EditableCell>
            <td className="actions">
              <button className="icon" title="Éditer la fiche" aria-label={`Éditer ${part.name}`} onClick={() => (cancelClick(), onEdit(part))}>
                <EditIcon />
              </button>
              <button className="icon danger" title="Supprimer" aria-label={`Supprimer ${part.name}`} onClick={() => (cancelClick(), onDelete(part))}>
                <DeleteIcon />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
