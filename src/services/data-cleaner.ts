import type { ExtractedCell } from '../types/table';

const FORMULA_PREFIX = /^[=+\-@]/;

export function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

export function cellText(element: Element): string {
  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('script, style, noscript, svg').forEach((node) => {
    node.remove();
  });
  return normalizeText(clone.textContent);
}

export function firstHref(element: Element): string | undefined {
  const anchor =
    element instanceof HTMLAnchorElement
      ? element
      : element.querySelector('a[href]');
  const href = anchor?.getAttribute('href')?.trim();
  if (!href || href.startsWith('javascript:')) return undefined;
  try {
    return new URL(href, document.baseURI).href;
  } catch {
    return href;
  }
}

export function toExtractedCell(element: Element): ExtractedCell {
  return {
    text: cellText(element),
    href: firstHref(element),
  };
}

export function uniqueHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((header, index) => {
    const base = normalizeText(header) || `Columna ${index + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} ${count + 1}`;
  });
}

export function dropEmptyRows(rows: ExtractedCell[][]): ExtractedCell[][] {
  return rows.filter((row) => row.some((cell) => cell.text.length > 0));
}

export function padRows(
  rows: ExtractedCell[][],
  columnCount: number,
): ExtractedCell[][] {
  return rows.map((row) => {
    const next = row.slice(0, columnCount);
    while (next.length < columnCount) next.push({ text: '' });
    return next;
  });
}

export function protectSpreadsheetValue(value: string): string {
  return FORMULA_PREFIX.test(value) ? `'${value}` : value;
}

export function csvEscape(value: string): string {
  const safe = protectSpreadsheetValue(value);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function slugify(value: string): string {
  return (
    normalizeText(value)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'datos'
  );
}

export function isVisible(element: Element): boolean {
  if (!(element instanceof HTMLElement)) return true;
  const style = getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (Number(style.opacity) === 0) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function looksLikeNavigation(element: Element): boolean {
  return Boolean(
    element.closest('nav, header, footer, [role="navigation"], [role="menubar"]'),
  );
}
