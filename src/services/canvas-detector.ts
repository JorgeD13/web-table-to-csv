import type { CanvasCapture, DetectedDataset } from '../types/table';
import { marksToMatrix, type TextMark } from './canvas-grid';
import {
  dropEmptyRows,
  isVisible,
  padRows,
  toExtractedCell,
  uniqueHeaders,
} from './data-cleaner';

const HIGHLIGHT_ATTR = 'data-tabula-id';
const MIN_CANVAS_WIDTH = 180;
const MIN_CANVAS_HEIGHT = 80;

export interface CanvasHookRecord extends TextMark {
  canvasIndex: number;
}

export interface CanvasScan {
  datasets: DetectedDataset[];
  captures: CanvasCapture[];
  dataCanvasCount: number;
  hookReady: boolean;
  missedPaint: boolean;
}

interface HookQueryResult {
  hooked: boolean;
  records: CanvasHookRecord[];
}

export function findDataCanvases(): HTMLCanvasElement[] {
  return Array.from(document.querySelectorAll('canvas')).filter((canvas) => {
    if (!isVisible(canvas)) return false;
    const rect = canvas.getBoundingClientRect();
    return rect.width >= MIN_CANVAS_WIDTH && rect.height >= MIN_CANVAS_HEIGHT;
  });
}

export async function scanCanvasStructures(): Promise<CanvasScan> {
  const canvases = findDataCanvases();
  if (canvases.length === 0) {
    return {
      datasets: [],
      captures: [],
      dataCanvasCount: 0,
      hookReady: false,
      missedPaint: false,
    };
  }

  const datasets: DetectedDataset[] = [];
  const captures: CanvasCapture[] = [];

  const accessibility = scanAccessibilityMirrors(canvases);
  datasets.push(...accessibility);

  const hook = await queryCanvasHook();
  const painted = datasetsFromHook(canvases, hook.records);
  datasets.push(...painted);

  const solved = new Set(
    datasets.map((dataset) => dataset.id.replace(/-a11y$|-paint$/, '')),
  );

  canvases.forEach((canvas, index) => {
    const id = `canvas-${index + 1}`;
    canvas.setAttribute(HIGHLIGHT_ATTR, id);
    if (solved.has(id) || painted.some((dataset) => dataset.id === `${id}-paint`)) {
      return;
    }
    captures.push(captureCanvas(canvas, id, index));
  });

  const missedPaint =
    canvases.length > 0 && painted.length === 0 && accessibility.length === 0;

  return {
    datasets,
    captures,
    dataCanvasCount: canvases.length,
    hookReady: hook.hooked,
    missedPaint,
  };
}

function scanAccessibilityMirrors(canvases: HTMLCanvasElement[]): DetectedDataset[] {
  const grids = Array.from(
    document.querySelectorAll<HTMLElement>(
      '[role="table"], [role="grid"], [role="treegrid"]',
    ),
  );

  return grids.flatMap((grid, index) => {
    const rows = Array.from(grid.querySelectorAll<HTMLElement>('[role="row"]')).filter(
      (row) => row.closest('[role="table"], [role="grid"], [role="treegrid"]') === grid,
    );
    if (rows.length < 2) return [];

    const matrix = rows.map((row) =>
      Array.from(
        row.querySelectorAll<HTMLElement>(
          '[role="cell"], [role="gridcell"], [role="columnheader"], [role="rowheader"]',
        ),
      )
        .filter((cell) => cell.closest('[role="row"]') === row)
        .map((cell) => toExtractedCell(cell)),
    );

    const columnCount = Math.max(0, ...matrix.map((row) => row.length));
    if (columnCount < 2) return [];

    const padded = padRows(matrix, columnCount);
    const firstRow = rows[0];
    const firstPadded = padded[0];
    if (!firstRow || !firstPadded) return [];

    const hasHeader = firstRow.querySelectorAll('[role="columnheader"]').length > 0;
    const headers = uniqueHeaders(
      (hasHeader
        ? firstPadded
        : firstPadded.map((_, column) => ({ text: `Columna ${column + 1}` }))
      ).map((cell, column) => cell.text || `Columna ${column + 1}`),
    );
    const body = dropEmptyRows(hasHeader ? padded.slice(1) : padded);
    if (body.length === 0) return [];

    const canvas = nearestCanvas(grid, canvases) ?? canvases[0];
    const canvasIndex = canvas ? canvases.indexOf(canvas) + 1 : index + 1;
    const id = `canvas-${canvasIndex}-a11y`;
    if (canvas) canvas.setAttribute(HIGHLIGHT_ATTR, id);

    return [
      {
        id,
        kind: 'canvas' as const,
        label: grid.getAttribute('aria-label') || `Canvas accesible ${index + 1}`,
        headers,
        rows: body,
        warnings: ['Datos leídos desde el espejo de accesibilidad del canvas.'],
        confidence: 0.9,
      },
    ];
  });
}

function datasetsFromHook(
  canvases: HTMLCanvasElement[],
  records: CanvasHookRecord[],
): DetectedDataset[] {
  return canvases.flatMap((canvas, index) => {
    const marks = records
      .filter((record) => record.canvasIndex === index)
      .map((record) => ({ text: record.text, x: record.x, y: record.y }));
    const matrix = marksToMatrix(marks);
    if (!matrix) return [];

    const id = `canvas-${index + 1}-paint`;
    canvas.setAttribute(HIGHLIGHT_ATTR, id);
    return [
      {
        id,
        kind: 'canvas' as const,
        label: canvas.getAttribute('aria-label') || `Canvas ${index + 1}`,
        headers: matrix.headers,
        rows: matrix.rows,
        warnings: ['Texto reconstruido a partir de las llamadas de dibujo del canvas.'],
        confidence: 0.84,
      },
    ];
  });
}

function canvasToWhitePng(canvas: HTMLCanvasElement): string {
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  const context = copy.getContext('2d');
  if (!context) return canvas.toDataURL('image/png');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, copy.width, copy.height);
  context.drawImage(canvas, 0, 0);
  return copy.toDataURL('image/png');
}

function captureCanvas(
  canvas: HTMLCanvasElement,
  id: string,
  index: number,
): CanvasCapture {
  try {
    return {
      id,
      label: canvas.getAttribute('aria-label') || `Canvas ${index + 1}`,
      dataUrl: canvasToWhitePng(canvas),
      tainted: false,
    };
  } catch {
    return {
      id,
      label: canvas.getAttribute('aria-label') || `Canvas ${index + 1}`,
      dataUrl: null,
      tainted: true,
    };
  }
}

function queryCanvasHook(): Promise<HookQueryResult> {
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve({ hooked: false, records: [] });
    }, 300);

    function onMessage(event: MessageEvent) {
      if (event.source !== window) return;
      const data = event.data as
        | { source?: string; type?: string; hooked?: boolean; records?: CanvasHookRecord[] }
        | undefined;
      if (!data || data.source !== 'tabula-main' || data.type !== 'TABULA_CANVAS_RESULT') {
        return;
      }
      window.clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      resolve({
        hooked: Boolean(data.hooked),
        records: data.records ?? [],
      });
    }

    window.addEventListener('message', onMessage);
    window.postMessage(
      { source: 'tabula-isolated', type: 'TABULA_CANVAS_QUERY' },
      '*',
    );
  });
}

function nearestCanvas(
  element: HTMLElement,
  canvases: HTMLCanvasElement[],
): HTMLCanvasElement | null {
  const parent = element.parentElement;
  if (!parent) return canvases[0] ?? null;
  return (
    canvases.find((canvas) => parent.contains(canvas) || canvas.parentElement === parent) ??
    canvases[0] ??
    null
  );
}
