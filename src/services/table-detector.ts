import type { DetectedDataset, ExtractedCell } from '../types/table';
import {
  cellText,
  dropEmptyRows,
  isVisible,
  padRows,
  toExtractedCell,
  uniqueHeaders,
} from './data-cleaner';

const HIGHLIGHT_ATTR = 'data-tabula-id';

export function scanTabularStructures(root: ParentNode = document): DetectedDataset[] {
  const datasets: DetectedDataset[] = [];
  datasets.push(...detectHtmlTables(root));
  datasets.push(...detectAriaGrids(root));
  datasets.push(...detectCssGrids(root));
  return datasets;
}

export function findDatasetElement(datasetId: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[${HIGHLIGHT_ATTR}="${datasetId}"]`);
}

function markElement(element: HTMLElement, id: string): void {
  element.setAttribute(HIGHLIGHT_ATTR, id);
}

function detectHtmlTables(root: ParentNode): DetectedDataset[] {
  const tables = Array.from(root.querySelectorAll('table')).filter(
    (table) => isVisible(table) && !table.parentElement?.closest('table'),
  );

  return tables.flatMap((table, index) => {
    const matrix = extractHtmlTable(table);
    if (!matrix) return [];
    const id = `html-table-${index + 1}`;
    markElement(table, id);
    return [
      {
        id,
        kind: 'html-table' as const,
        label: tableLabel(table, index),
        headers: matrix.headers,
        rows: matrix.rows,
        warnings: collectTableWarnings(table, matrix.rows.length),
        confidence: tableConfidence(table, matrix.rows.length, matrix.headers.length),
      },
    ];
  });
}

function extractHtmlTable(
  table: HTMLTableElement,
): { headers: string[]; rows: ExtractedCell[][] } | null {
  const grid: ExtractedCell[][] = [];
  const occupied: boolean[][] = [];

  Array.from(table.rows).forEach((row, rowIndex) => {
    grid[rowIndex] ??= [];
    occupied[rowIndex] ??= [];
    let columnIndex = 0;

    Array.from(row.cells).forEach((cell) => {
      while (occupied[rowIndex]?.[columnIndex]) columnIndex += 1;
      const rowSpan = Math.max(cell.rowSpan || 1, 1);
      const colSpan = Math.max(cell.colSpan || 1, 1);
      const extracted = toExtractedCell(cell);

      for (let rowOffset = 0; rowOffset < rowSpan; rowOffset += 1) {
        const targetRow = rowIndex + rowOffset;
        occupied[targetRow] ??= [];
        grid[targetRow] ??= [];
        for (let colOffset = 0; colOffset < colSpan; colOffset += 1) {
          occupied[targetRow][columnIndex + colOffset] = true;
          grid[targetRow][columnIndex + colOffset] =
            rowOffset === 0 && colOffset === 0 ? extracted : { text: '' };
        }
      }

      columnIndex += colSpan;
    });
  });

  const columnCount = Math.max(0, ...grid.map((row) => row.length));
  if (columnCount < 2 || grid.length < 2) return null;

  const padded = padRows(grid, columnCount);
  const headerRowCount = countHeaderRows(table);
  const headerSource = padded.slice(0, Math.max(headerRowCount, 1));
  const body = dropEmptyRows(padded.slice(headerSource.length));
  if (body.length === 0) return null;

  if (!headerSource[0]) return null;
  const headers = uniqueHeaders(flattenHeaderRows(headerSource, columnCount));

  return { headers, rows: body };
}

function inheritedHeaderText(row: ExtractedCell[], columnIndex: number): string {
  for (let index = columnIndex; index >= 0; index -= 1) {
    const text = row[index]?.text ?? '';
    if (text) return text;
  }
  return '';
}

function flattenHeaderRows(headerRows: ExtractedCell[][], columnCount: number): string[] {
  return Array.from({ length: columnCount }, (_, columnIndex) => {
    const parts: string[] = [];
    for (const row of headerRows) {
      const text = inheritedHeaderText(row, columnIndex);
      if (text && parts[parts.length - 1] !== text) parts.push(text);
    }
    return parts.join(' / ') || `Columna ${columnIndex + 1}`;
  });
}

function countHeaderRows(table: HTMLTableElement): number {
  if (table.tHead?.rows.length) return table.tHead.rows.length;
  const first = table.rows[0];
  if (!first) return 0;
  const cells = Array.from(first.cells);
  return cells.length > 0 && cells.every((cell) => cell.tagName === 'TH') ? 1 : 0;
}

function tableLabel(table: HTMLTableElement, index: number): string {
  const caption = table.caption ? cellText(table.caption) : '';
  if (caption) return caption;
  const heading = table.closest('section, article, div')?.querySelector('h1, h2, h3');
  if (heading) {
    const text = cellText(heading);
    if (text) return text;
  }
  return `Tabla ${index + 1}`;
}

function tableConfidence(
  table: HTMLTableElement,
  rowCount: number,
  columnCount: number,
): number {
  let score = 0.55;
  if (table.tHead) score += 0.15;
  if (table.querySelector('th')) score += 0.1;
  if (rowCount >= 3) score += 0.1;
  if (columnCount >= 3) score += 0.05;
  if (table.getAttribute('role') === 'presentation') score -= 0.3;
  return Math.max(0.2, Math.min(score, 0.98));
}

function collectTableWarnings(element: HTMLElement, visibleRows: number): string[] {
  const warnings: string[] = [];
  if (isProbablyVirtualized(element, visibleRows)) {
    warnings.push(
      'Esta tabla parece virtualizada: solo están en el DOM las filas visibles.',
    );
  }
  if (element.querySelector('[style*="text-overflow"], .truncate, .ellipsis')) {
    warnings.push('Hay celdas recortadas visualmente; el texto exportado puede estar incompleto.');
  }
  return warnings;
}

function detectAriaGrids(root: ParentNode): DetectedDataset[] {
  const grids = Array.from(
    root.querySelectorAll<HTMLElement>(
      '[role="table"], [role="grid"], [role="treegrid"]',
    ),
  ).filter((grid) => isVisible(grid) && grid.tagName !== 'TABLE');

  return grids.flatMap((grid, index) => {
    const rows = Array.from(
      grid.querySelectorAll<HTMLElement>('[role="row"]'),
    ).filter((row) => row.closest('[role="table"], [role="grid"], [role="treegrid"]') === grid);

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
    const headerCells = firstRow.querySelectorAll('[role="columnheader"]');
    const hasHeader = headerCells.length > 0;
    const headers = uniqueHeaders(
      (hasHeader ? firstPadded : firstPadded.map((_, i) => ({ text: `Columna ${i + 1}` }))).map(
        (cell, i) => cell.text || `Columna ${i + 1}`,
      ),
    );
    const body = dropEmptyRows(hasHeader ? padded.slice(1) : padded);
    if (body.length === 0) return [];

    const id = `aria-grid-${index + 1}`;
    markElement(grid, id);

    return [
      {
        id,
        kind: 'aria-grid' as const,
        label: grid.getAttribute('aria-label') || `Grid ARIA ${index + 1}`,
        headers,
        rows: body,
        warnings: collectTableWarnings(grid, body.length),
        confidence: 0.86,
      },
    ];
  });
}

function detectCssGrids(root: ParentNode): DetectedDataset[] {
  const candidates = Array.from(root.querySelectorAll<HTMLElement>('div, section, ul, ol'))
    .filter((element) => isVisible(element) && !element.closest('table, [role="grid"], [role="table"]'));

  const datasets: DetectedDataset[] = [];
  let index = 0;

  for (const element of candidates) {
    const extracted = extractCssGrid(element) ?? extractFlexRows(element);
    if (!extracted) continue;
    index += 1;
    const id = `css-grid-${index}`;
    markElement(element, id);
    datasets.push({
      id,
      kind: 'css-grid',
      label: element.getAttribute('aria-label') || `Grid visual ${index}`,
      headers: extracted.headers,
      rows: extracted.rows,
      warnings: collectTableWarnings(element, extracted.rows.length),
      confidence: extracted.confidence,
    });
  }

  return dedupeNested(datasets);
}

function extractCssGrid(
  element: HTMLElement,
): { headers: string[]; rows: ExtractedCell[][]; confidence: number } | null {
  const style = getComputedStyle(element);
  if (style.display !== 'grid' && style.display !== 'inline-grid') return null;

  const children = visibleChildren(element);
  if (children.length < 6) return null;

  const rowLike = children.filter((child) => visibleChildren(child).length >= 2);
  if (rowLike.length >= 3 && rowLike.length / children.length >= 0.7) {
    return matrixFromRows(rowLike, 0.78);
  }

  const columnCount = style.gridTemplateColumns.split(' ').filter(Boolean).length;
  if (columnCount < 2) return null;
  if (children.length < columnCount * 3) return null;
  if (children.length % columnCount !== 0) return null;

  const rows: ExtractedCell[][] = [];
  for (let i = 0; i < children.length; i += columnCount) {
    rows.push(children.slice(i, i + columnCount).map((child) => toExtractedCell(child)));
  }

  return finalizeMatrix(rows, 0.72);
}

function extractFlexRows(
  element: HTMLElement,
): { headers: string[]; rows: ExtractedCell[][]; confidence: number } | null {
  const children = visibleChildren(element);
  if (children.length < 3) return null;

  const rows = children.filter((child) => {
    const display = getComputedStyle(child).display;
    return (
      (display === 'flex' || display === 'grid' || child.getAttribute('role') === 'row') &&
      visibleChildren(child).length >= 2
    );
  });

  if (rows.length < 3 || rows.length / children.length < 0.75) return null;
  return matrixFromRows(rows, 0.7);
}

function matrixFromRows(
  rows: HTMLElement[],
  confidence: number,
): { headers: string[]; rows: ExtractedCell[][]; confidence: number } | null {
  const matrix = rows.map((row) => visibleChildren(row).map((cell) => toExtractedCell(cell)));
  return finalizeMatrix(matrix, confidence);
}

function finalizeMatrix(
  matrix: ExtractedCell[][],
  confidence: number,
): { headers: string[]; rows: ExtractedCell[][]; confidence: number } | null {
  const columnCount = Math.max(0, ...matrix.map((row) => row.length));
  if (columnCount < 2 || matrix.length < 3) return null;

  const padded = padRows(matrix, columnCount);
  const first = padded[0];
  if (!first) return null;
  const looksLikeHeader = first.every((cell) => cell.text.length > 0 && cell.text.length < 40);
  const headers = uniqueHeaders(
    looksLikeHeader
      ? first.map((cell, index) => cell.text || `Columna ${index + 1}`)
      : first.map((_, index) => `Columna ${index + 1}`),
  );
  const body = dropEmptyRows(looksLikeHeader ? padded.slice(1) : padded);
  if (body.length < 2) return null;
  return { headers, rows: body, confidence };
}

function visibleChildren(element: HTMLElement): HTMLElement[] {
  return Array.from(element.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement && isVisible(child),
  );
}

function isProbablyVirtualized(element: HTMLElement, visibleRows: number): boolean {
  const scroller = findScrollParent(element);
  if (!scroller) return false;
  return scroller.scrollHeight > scroller.clientHeight * 1.6 && visibleRows <= 40;
}

function findScrollParent(element: HTMLElement): HTMLElement | null {
  let current: HTMLElement | null = element;
  while (current) {
    const style = getComputedStyle(current);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      current.scrollHeight > current.clientHeight + 8
    ) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

function dedupeNested(datasets: DetectedDataset[]): DetectedDataset[] {
  return datasets.filter((dataset) => {
    const element = findDatasetElement(dataset.id);
    if (!element) return true;
    return !datasets.some((other) => {
      if (other.id === dataset.id) return false;
      const otherElement = findDatasetElement(other.id);
      return Boolean(otherElement && otherElement !== element && otherElement.contains(element));
    });
  });
}
