import type { ReactNode } from 'react';

interface Props {
  title: string;
  wide?: boolean;
  actions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

export function SidePanel({ title, wide, actions, onClose, children }: Props) {
  return (
    <aside className={wide ? 'panel wide' : 'panel'}>
      <header>
        <h2>{title}</h2>
        {actions}
        <button onClick={onClose} aria-label="Fermer le panel">
          ✕
        </button>
      </header>
      <div className="panel-body">{children}</div>
    </aside>
  );
}
