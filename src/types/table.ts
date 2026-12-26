export type DatasetKind =
  | 'html-table'
  | 'aria-grid'
  | 'css-grid'
  | 'repeating-list'
  | 'canvas';

export type ExportFormat = 'csv' | 'xlsx' | 'tsv';

export interface ExtractedCell {
  text: string;
  href?: string;
}

export interface DetectedDataset {
  id: string;
  kind: DatasetKind;
  label: string;
  headers: string[];
  rows: ExtractedCell[][];
  warnings: string[];
  confidence: number;
}

export interface CanvasCapture {
  id: string;
  label: string;
  dataUrl: string | null;
  tainted: boolean;
}

export interface ScanResult {
  pageTitle: string;
  pageUrl: string;
  datasets: DetectedDataset[];
  pageWarnings: string[];
  needsReload: boolean;
  canvasCaptures: CanvasCapture[];
}

export interface ExportPreferences {
  format: ExportFormat;
  includeHeaders: boolean;
  includeLinks: boolean;
}

export interface ColumnSelection {
  index: number;
  name: string;
  enabled: boolean;
}

export type TabulaMessage =
  | { type: 'TABULA_PING' }
  | { type: 'TABULA_SCAN' }
  | { type: 'TABULA_HIGHLIGHT'; datasetId: string | null }
  | { type: 'TABULA_CAPTURE_TAB' };

export const DEFAULT_PREFERENCES: ExportPreferences = {
  format: 'csv',
  includeHeaders: true,
  includeLinks: false,
};

export const KIND_LABELS: Record<DatasetKind, string> = {
  'html-table': 'Tabla HTML',
  'aria-grid': 'Grid ARIA',
  'css-grid': 'Grid visual',
  'repeating-list': 'Listado',
  canvas: 'Canvas',
};
