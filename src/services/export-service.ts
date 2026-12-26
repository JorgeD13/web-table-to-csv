import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type {
  ColumnSelection,
  DetectedDataset,
  ExportFormat,
  ExportPreferences,
  ExtractedCell,
} from '../types/table';
import { csvEscape, protectSpreadsheetValue, slugify } from './data-cleaner';

export interface ExportPayload {
  filename: string;
  mimeType: string;
  blob: Blob;
}

export function materializeDataset(
  dataset: DetectedDataset,
  columns: ColumnSelection[],
  preferences: ExportPreferences,
): { headers: string[]; rows: string[][] } {
  const enabled = columns.filter((column) => column.enabled);
  const headers = enabled.map((column) => column.name);
  const rows = dataset.rows.map((row) =>
    enabled.map((column) => formatCell(row[column.index], preferences.includeLinks)),
  );
  return { headers, rows };
}

export function toDelimited(
  headers: string[],
  rows: string[][],
  delimiter: ',' | '\t',
  includeHeaders: boolean,
): string {
  const escape = delimiter === ',' ? csvEscape : tsvEscape;
  const lines = [
    ...(includeHeaders ? [headers.map(escape).join(delimiter)] : []),
    ...rows.map((row) => row.map(escape).join(delimiter)),
  ];
  return `${delimiter === ',' ? '\uFEFF' : ''}${lines.join('\r\n')}`;
}

export function buildExport(
  dataset: DetectedDataset,
  columns: ColumnSelection[],
  preferences: ExportPreferences,
  pageTitle: string,
): ExportPayload {
  const { headers, rows } = materializeDataset(dataset, columns, preferences);
  const base = `${slugify(pageTitle)}-${slugify(dataset.label)}`;

  if (preferences.format === 'xlsx') {
    return {
      filename: `${base}.xlsx`,
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      blob: new Blob([workbookBuffer(headers, rows, preferences.includeHeaders)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    };
  }

  const delimiter = preferences.format === 'tsv' ? '\t' : ',';
  const text = toDelimited(headers, rows, delimiter, preferences.includeHeaders);
  return {
    filename: `${base}.${preferences.format === 'tsv' ? 'tsv' : 'csv'}`,
    mimeType: preferences.format === 'tsv' ? 'text/tab-separated-values' : 'text/csv;charset=utf-8',
    blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
  };
}

export async function buildZipExport(
  datasets: Array<{
    dataset: DetectedDataset;
    columns: ColumnSelection[];
  }>,
  preferences: ExportPreferences,
  pageTitle: string,
): Promise<ExportPayload> {
  const zip = new JSZip();

  datasets.forEach(({ dataset, columns }, index) => {
    const payload = buildExport(dataset, columns, preferences, pageTitle);
    zip.file(`${index + 1}-${payload.filename}`, payload.blob);
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    filename: `${slugify(pageTitle)}-tabula.zip`,
    mimeType: 'application/zip',
    blob,
  };
}

export function downloadPayload(payload: ExportPayload): void {
  const url = URL.createObjectURL(payload.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = payload.filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function copyDelimited(
  dataset: DetectedDataset,
  columns: ColumnSelection[],
  preferences: ExportPreferences,
): Promise<void> {
  const { headers, rows } = materializeDataset(dataset, columns, preferences);
  const text = toDelimited(headers, rows, '\t', preferences.includeHeaders);
  await navigator.clipboard.writeText(text);
}

function formatCell(cell: ExtractedCell | undefined, includeLinks: boolean): string {
  if (!cell) return '';
  if (includeLinks && cell.href && cell.href !== cell.text) {
    return cell.text ? `${cell.text} (${cell.href})` : cell.href;
  }
  return cell.text;
}

function tsvEscape(value: string): string {
  return protectSpreadsheetValue(value).replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
}

function workbookBuffer(
  headers: string[],
  rows: string[][],
  includeHeaders: boolean,
): ArrayBuffer {
  const data = includeHeaders ? [headers, ...rows] : rows;
  const sheet = XLSX.utils.aoa_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Datos');
  return XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}

export function defaultColumns(dataset: DetectedDataset): ColumnSelection[] {
  return dataset.headers.map((name, index) => ({
    index,
    name,
    enabled: true,
  }));
}

export function formatLabel(format: ExportFormat): string {
  if (format === 'xlsx') return 'Excel (.xlsx)';
  if (format === 'tsv') return 'TSV';
  return 'CSV';
}
