import type { ColumnSelection, DetectedDataset } from '../types/table';

interface TablePreviewProps {
  dataset: DetectedDataset;
  columns: ColumnSelection[];
}

export function TablePreview({ dataset, columns }: TablePreviewProps) {
  const enabled = columns.filter((column) => column.enabled);
  const previewRows = dataset.rows.slice(0, 8);

  if (enabled.length === 0) {
    return <p className="muted">Activa al menos una columna para ver la vista previa.</p>;
  }

  return (
    <div className="preview-wrap">
      <table className="preview-table">
        <thead>
          <tr>
            {enabled.map((column) => (
              <th key={column.index}>{column.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {previewRows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {enabled.map((column) => (
                <td key={column.index} title={row[column.index]?.text}>
                  {row[column.index]?.text || '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {dataset.rows.length > previewRows.length ? (
        <p className="muted">
          Mostrando {previewRows.length} de {dataset.rows.length} filas.
        </p>
      ) : null}
    </div>
  );
}
