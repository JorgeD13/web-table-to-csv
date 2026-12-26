import type { ColumnSelection } from '../types/table';

interface ColumnSelectorProps {
  columns: ColumnSelection[];
  onChange: (columns: ColumnSelection[]) => void;
}

export function ColumnSelector({ columns, onChange }: ColumnSelectorProps) {
  function update(index: number, patch: Partial<ColumnSelection>) {
    onChange(
      columns.map((column) =>
        column.index === index ? { ...column, ...patch } : column,
      ),
    );
  }

  return (
    <div className="column-selector">
      {columns.map((column) => (
        <label key={column.index} className="column-row">
          <input
            type="checkbox"
            checked={column.enabled}
            onChange={(event) => update(column.index, { enabled: event.target.checked })}
          />
          <input
            type="text"
            value={column.name}
            onChange={(event) => update(column.index, { name: event.target.value })}
          />
        </label>
      ))}
    </div>
  );
}
