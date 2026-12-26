import type { ExtractedCell } from '../types/table';
import { dropEmptyRows, padRows, uniqueHeaders } from './data-cleaner';

export interface TextMark {
  text: string;
  x: number;
  y: number;
}

export function marksToMatrix(
  marks: TextMark[],
): { headers: string[]; rows: ExtractedCell[][] } | null {
  const cleaned = marks
    .map((mark) => ({ ...mark, text: mark.text.replace(/\s+/g, ' ').trim() }))
    .filter((mark) => mark.text.length > 0);

  if (cleaned.length < 4) return null;

  const lines = clusterLines(cleaned);
  if (lines.length < 2) return null;

  const matrix = lines.map((line) =>
    clusterCells(line).map((text) => ({ text })),
  );
  const columnCount = Math.max(0, ...matrix.map((row) => row.length));
  if (columnCount < 2) return null;

  const padded = padRows(matrix, columnCount);
  const first = padded[0];
  if (!first) return null;

  const looksLikeHeader = first.every(
    (cell) => cell.text.length > 0 && cell.text.length < 40,
  );
  const headers = uniqueHeaders(
    looksLikeHeader
      ? first.map((cell, index) => cell.text || `Columna ${index + 1}`)
      : first.map((_, index) => `Columna ${index + 1}`),
  );
  const rows = dropEmptyRows(looksLikeHeader ? padded.slice(1) : padded);
  if (rows.length === 0) return null;
  return { headers, rows };
}

function clusterLines(marks: TextMark[]): TextMark[][] {
  const sorted = [...marks].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TextMark[][] = [];

  for (const mark of sorted) {
    const line = lines.find((candidate) => {
      const first = candidate[0];
      return first ? Math.abs(first.y - mark.y) <= 12 : false;
    });
    if (line) line.push(mark);
    else lines.push([mark]);
  }

  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

function clusterCells(line: TextMark[]): string[] {
  const mostlyChars = line.every((mark) => mark.text.length <= 1);
  if (!mostlyChars) {
    return line.map((mark) => mark.text);
  }

  const cells: string[] = [];
  let current = line[0]?.text ?? '';
  for (let index = 1; index < line.length; index += 1) {
    const previous = line[index - 1];
    const mark = line[index];
    if (!previous || !mark) continue;
    if (mark.x - previous.x > 18) {
      cells.push(current.trim());
      current = mark.text;
    } else {
      current += mark.text;
    }
  }
  if (current.trim()) cells.push(current.trim());
  return cells;
}
