import type { DetectedDataset, ExtractedCell } from '../types/table';
import {
  cellText,
  dropEmptyRows,
  firstHref,
  isVisible,
  looksLikeNavigation,
  padRows,
  uniqueHeaders,
} from './data-cleaner';

const HIGHLIGHT_ATTR = 'data-tabula-id';
const MIN_ITEMS = 3;

interface FieldSample {
  key: string;
  label: string;
  values: ExtractedCell[];
}

export function scanRepeatingLists(root: ParentNode = document): DetectedDataset[] {
  const parents = Array.from(root.querySelectorAll<HTMLElement>('body, main, section, article, div, ul, ol'));
  const datasets: DetectedDataset[] = [];
  let index = 0;

  for (const parent of parents) {
    if (!isVisible(parent) || looksLikeNavigation(parent)) continue;
    if (parent.closest('table, [role="table"], [role="grid"], [data-tabula-id]')) continue;

    const groups = groupRepeatingChildren(parent);
    for (const items of groups) {
      const extracted = extractList(items);
      if (!extracted) continue;
      index += 1;
      const id = `repeating-list-${index}`;
      parent.setAttribute(HIGHLIGHT_ATTR, id);
      datasets.push({
        id,
        kind: 'repeating-list',
        label: listLabel(parent, index),
        headers: extracted.headers,
        rows: extracted.rows,
        warnings: extracted.warnings,
        confidence: extracted.confidence,
      });
    }
  }

  return pickBestLists(datasets);
}

function groupRepeatingChildren(parent: HTMLElement): HTMLElement[][] {
  const children = Array.from(parent.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement && isVisible(child),
  );
  if (children.length < MIN_ITEMS) return [];

  const buckets = new Map<string, HTMLElement[]>();
  for (const child of children) {
    const signature = itemSignature(child);
    const list = buckets.get(signature) ?? [];
    list.push(child);
    buckets.set(signature, list);
  }

  return Array.from(buckets.values()).filter((items) => items.length >= MIN_ITEMS);
}

function itemSignature(element: HTMLElement): string {
  const classes = Array.from(element.classList)
    .filter((name) => !/\d{3,}|css-|sc-|jsx-/.test(name))
    .sort()
    .slice(0, 4)
    .join('.');
  const childTags = Array.from(element.children)
    .slice(0, 8)
    .map((child) => child.tagName)
    .join('>');
  return `${element.tagName}|${classes}|${childTags}`;
}

function extractList(
  items: HTMLElement[],
): { headers: string[]; rows: ExtractedCell[][]; warnings: string[]; confidence: number } | null {
  const sample = items[0];
  if (!sample) return null;
  const sampleFields = collectFields(sample);
  if (sampleFields.length < 2) return null;

  const aligned: FieldSample[] = sampleFields.map((field) => ({
    ...field,
    values: items.map((item) => readField(item, field.key)),
  }));

  const useful = aligned.filter((field) => {
    const filled = field.values.filter((value) => value.text || value.href).length;
    return filled / items.length >= 0.5;
  });

  if (useful.length < 2) return null;

  const headers = uniqueHeaders(useful.map((field) => field.label));
  const rows = dropEmptyRows(
    padRows(
      items.map((_, rowIndex) =>
        useful.map((field) => field.values[rowIndex] ?? { text: '' }),
      ),
      headers.length,
    ),
  );

  if (rows.length < MIN_ITEMS) return null;

  const warnings: string[] = [];
  if (items.some((item) => item.querySelector('.truncate, .ellipsis, [style*="ellipsis"]'))) {
    warnings.push('Algunos textos del listado están recortados en pantalla.');
  }

  const confidence = Math.min(0.92, 0.58 + useful.length * 0.05 + Math.min(items.length, 8) * 0.02);
  return { headers, rows, warnings, confidence };
}

function collectFields(item: HTMLElement): Array<{ key: string; label: string }> {
  const fields: Array<{ key: string; label: string }> = [];
  const seen = new Set<string>();

  const candidates = Array.from(
    item.querySelectorAll<HTMLElement>(
      'h1, h2, h3, h4, h5, h6, a, p, span, strong, em, li, dt, dd, img, time, [data-field]',
    ),
  ).filter((node) => isVisible(node) && (cellText(node) || node instanceof HTMLImageElement));

  for (const node of candidates) {
    if (
      node.querySelector('h1, h2, h3, h4, p, img') &&
      !(node instanceof HTMLAnchorElement) &&
      !/^H[1-6]$/.test(node.tagName)
    ) {
      continue;
    }
    if (node instanceof HTMLAnchorElement && node.closest('h1, h2, h3, h4, h5, h6')) {
      continue;
    }
    const key = fieldKey(item, node);
    if (seen.has(key)) continue;
    seen.add(key);
    fields.push({ key, label: fieldLabel(node, fields.length) });
    if (fields.length >= 8) break;
  }

  if (fields.length < 2) {
    const text = cellText(item);
    if (text) fields.push({ key: ':scope', label: 'Texto' });
    const href = firstHref(item);
    if (href) fields.push({ key: ':link', label: 'Enlace' });
  }

  return fields;
}

function fieldKey(root: HTMLElement, node: HTMLElement): string {
  const parts: string[] = [];
  let current: HTMLElement | null = node;
  while (current && current !== root) {
    const parent: HTMLElement | null = current.parentElement;
    if (!parent) break;
    const index = Array.from(parent.children).indexOf(current) + 1;
    parts.unshift(`${current.tagName.toLowerCase()}:nth-child(${index})`);
    current = parent;
  }
  return parts.join('>') || ':scope';
}

function readField(item: HTMLElement, key: string): ExtractedCell {
  if (key === ':scope') return { text: cellText(item), href: firstHref(item) };
  if (key === ':link') return { text: firstHref(item) ?? '', href: firstHref(item) };

  const node = item.querySelector<HTMLElement>(key);
  if (!node) return { text: '' };
  if (node instanceof HTMLImageElement) {
    return {
      text: node.alt || node.src,
      href: node.src,
    };
  }
  return {
    text: cellText(node),
    href: firstHref(node),
  };
}

function fieldLabel(node: HTMLElement, index: number): string {
  const explicit = node.getAttribute('data-field') || node.getAttribute('aria-label');
  if (explicit) return explicit;
  if (/^H[1-6]$/.test(node.tagName)) return 'Título';
  if (node instanceof HTMLImageElement) return 'Imagen';
  if (node instanceof HTMLTimeElement) return 'Fecha';
  if (node instanceof HTMLAnchorElement) return 'Enlace';
  if (looksLikePrice(cellText(node))) return 'Precio';
  const className = Array.from(node.classList).find((name) => /price|title|name|salary|location|company/i.test(name));
  if (className) return className.replace(/[-_]/g, ' ');
  return `Campo ${index + 1}`;
}

function looksLikePrice(value: string): boolean {
  return /(?:\$|€|£|USD|EUR)\s?\d|\d+[.,]\d{2}\s?(?:€|USD)/i.test(value);
}

function listLabel(parent: HTMLElement, index: number): string {
  const heading = parent.previousElementSibling;
  if (heading && /^H[1-6]$/.test(heading.tagName)) {
    const text = cellText(heading);
    if (text) return text;
  }
  const labelled = parent.getAttribute('aria-label');
  if (labelled) return labelled;
  return `Listado ${index}`;
}

function pickBestLists(datasets: DetectedDataset[]): DetectedDataset[] {
  return datasets
    .filter((dataset) => dataset.rows.length >= MIN_ITEMS && dataset.headers.length >= 2)
    .sort((a, b) => b.confidence - a.confidence || b.rows.length - a.rows.length)
    .slice(0, 8);
}
