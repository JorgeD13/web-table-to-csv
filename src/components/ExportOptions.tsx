import type { ExportPreferences } from '../types/table';
import { formatLabel } from '../services/export-service';

interface ExportOptionsProps {
  preferences: ExportPreferences;
  canExport: boolean;
  datasetCount: number;
  onChange: (preferences: ExportPreferences) => void;
  onCopy: () => void;
  onDownload: () => void;
  onDownloadAll: () => void;
}

export function ExportOptions({
  preferences,
  canExport,
  datasetCount,
  onChange,
  onCopy,
  onDownload,
  onDownloadAll,
}: ExportOptionsProps) {
  return (
    <div className="export-options">
      <label>
        Formato
        <select
          value={preferences.format}
          onChange={(event) =>
            onChange({
              ...preferences,
              format: event.target.value as ExportPreferences['format'],
            })
          }
        >
          <option value="csv">{formatLabel('csv')}</option>
          <option value="xlsx">{formatLabel('xlsx')}</option>
          <option value="tsv">{formatLabel('tsv')}</option>
        </select>
      </label>

      <label className="check">
        <input
          type="checkbox"
          checked={preferences.includeHeaders}
          onChange={(event) =>
            onChange({ ...preferences, includeHeaders: event.target.checked })
          }
        />
        Incluir encabezados
      </label>

      <label className="check">
        <input
          type="checkbox"
          checked={preferences.includeLinks}
          onChange={(event) =>
            onChange({ ...preferences, includeLinks: event.target.checked })
          }
        />
        Incluir enlaces
      </label>

      <div className="export-actions">
        <button type="button" disabled={!canExport} onClick={onCopy}>
          Copiar TSV
        </button>
        <button type="button" className="primary" disabled={!canExport} onClick={onDownload}>
          Descargar
        </button>
        {datasetCount > 1 ? (
          <button type="button" disabled={!canExport} onClick={onDownloadAll}>
            Descargar todo (.zip)
          </button>
        ) : null}
      </div>
    </div>
  );
}
