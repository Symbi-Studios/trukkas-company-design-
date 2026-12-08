import React from 'react';
import { Icon } from '../../assets/icons/Icon';

export type TableView = 'list' | 'board';

export interface ViewToggleProps {
  value?: TableView;
  onChange?: (value: TableView) => void;
  style?: React.CSSProperties;
  hideEmpty?: boolean;
  onHideEmptyChange?: (value: boolean) => void;
}

/** List / Board switch for a table's toolbar. */
export function ViewToggle({ value = 'list', onChange, style, hideEmpty = false, onHideEmptyChange }: ViewToggleProps) {
  return (
    <div className="tk-table-view-controls">
      <div className="tk-view-toggle" role="group" aria-label="View" style={style}>
        <button type="button" aria-pressed={value === 'list'} className={value === 'list' ? 'active' : undefined} onClick={() => onChange?.('list')}>
          <Icon name="list" size={15} /> List
        </button>
        <button type="button" aria-pressed={value === 'board'} className={value === 'board' ? 'active' : undefined} onClick={() => onChange?.('board')}>
          <Icon name="square-kanban" size={15} /> Board
        </button>
      </div>
      {value === 'board' && onHideEmptyChange && (
        <label className="tk-board-empty-toggle">
          <input type="checkbox" role="switch" checked={hideEmpty} onChange={(event) => onHideEmptyChange(event.target.checked)} />
          <span>Hide empty columns</span>
        </label>
      )}
    </div>
  );
}

/** Remembers a screen's list/board choice in this browser. */
export function useTableView(key: string): [TableView, (value: TableView) => void] {
  const storageKey = `trukkas-view:${key}`;
  const [view, setView] = React.useState<TableView>('list');
  React.useEffect(() => {
    try { if (window.localStorage.getItem(storageKey) === 'board') setView('board'); } catch { /* storage unavailable */ }
  }, [storageKey]);
  const update = React.useCallback((value: TableView) => {
    setView(value);
    try { window.localStorage.setItem(storageKey, value); } catch { /* storage unavailable */ }
  }, [storageKey]);
  return [view, update];
}
