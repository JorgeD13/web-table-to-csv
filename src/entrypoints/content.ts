import { scanCanvasStructures } from '../services/canvas-detector';
import { scanRepeatingLists } from '../services/list-detector';
import { findDatasetElement, scanTabularStructures } from '../services/table-detector';
import type { DetectedDataset, ScanResult, TabulaMessage } from '../types/table';

const HIGHLIGHT_CLASS = 'tabula-highlight';

export default defineContentScript({
  matches: ['<all_urls>'],
  registration: 'runtime',
  runAt: 'document_idle',
  main() {
    let lastDatasets: DetectedDataset[] = [];

    browser.runtime.onMessage.addListener((message: TabulaMessage, _sender, sendResponse) => {
      if (message.type === 'TABULA_PING') {
        sendResponse({ ok: true });
        return;
      }

      if (message.type === 'TABULA_SCAN') {
        void scanPage().then((result) => {
          lastDatasets = result.datasets;
          sendResponse(result);
        });
        return true;
      }

      if (message.type === 'TABULA_HIGHLIGHT') {
        highlightDataset(message.datasetId, lastDatasets);
        sendResponse({ ok: true });
      }
    });
  },
});

async function scanPage(): Promise<ScanResult> {
  clearHighlights();
  document.querySelectorAll('[data-tabula-id]').forEach((node) => {
    node.removeAttribute('data-tabula-id');
  });

  const tabular = scanTabularStructures();
  const lists = scanRepeatingLists();
  const canvas = await scanCanvasStructures();
  const datasets = [...tabular, ...lists, ...canvas.datasets]
    .filter((dataset) => dataset.rows.length > 0 && dataset.headers.length > 0)
    .sort((a, b) => b.confidence - a.confidence || b.rows.length - a.rows.length);

  return {
    pageTitle: document.title || 'pagina',
    pageUrl: location.href,
    datasets,
    pageWarnings: collectPageWarnings(datasets, canvas.dataCanvasCount, canvas.missedPaint),
    needsReload: canvas.missedPaint,
    canvasCaptures: canvas.captures,
  };
}

function collectPageWarnings(
  datasets: DetectedDataset[],
  dataCanvasCount: number,
  missedPaint: boolean,
): string[] {
  const warnings: string[] = [];

  if (dataCanvasCount > 0 && missedPaint) {
    warnings.push(
      'Hay un canvas con datos pintados. Si Tabula se abrió después del dibujo, recarga la página para leer el texto exacto.',
    );
  }

  const frames = Array.from(document.querySelectorAll('iframe'));
  if (frames.length > 0) {
    warnings.push(
      'Hay iframes. El contenido de otro origen no es accesible para la extensión.',
    );
  }

  if (datasets.length === 0 && dataCanvasCount === 0) {
    warnings.push(
      'No se detectaron tablas, grids ni listados repetitivos en el DOM visible.',
    );
  }

  return warnings;
}

function highlightDataset(datasetId: string | null, datasets: DetectedDataset[]): void {
  clearHighlights();
  if (!datasetId) return;

  const dataset = datasets.find((item) => item.id === datasetId);
  const element = dataset
    ? findDatasetElement(dataset.id) ??
      findDatasetElement(dataset.id.replace(/-a11y$|-paint$|-ocr$/, ''))
    : document.querySelector<HTMLElement>(`[data-tabula-id="${datasetId}"]`);
  if (!element) return;

  ensureHighlightStyle();
  element.classList.add(HIGHLIGHT_CLASS);
  element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function clearHighlights(): void {
  document.querySelectorAll(`.${HIGHLIGHT_CLASS}`).forEach((node) => {
    node.classList.remove(HIGHLIGHT_CLASS);
  });
}

function ensureHighlightStyle(): void {
  if (document.getElementById('tabula-highlight-style')) return;
  const style = document.createElement('style');
  style.id = 'tabula-highlight-style';
  style.textContent = `
    .${HIGHLIGHT_CLASS} {
      outline: 3px solid #0f766e !important;
      outline-offset: 3px !important;
    }
  `;
  document.documentElement.append(style);
}
