import { useEffect, useMemo, useState } from 'react';
import { ColumnSelector } from '../../components/ColumnSelector';
import { ExportOptions } from '../../components/ExportOptions';
import { FeedbackLink } from '../../components/FeedbackLink';
import { TablePreview } from '../../components/TablePreview';
import {
  buildExport,
  buildZipExport,
  copyDelimited,
  defaultColumns,
  downloadPayload,
} from '../../services/export-service';
import {
  buildFeedbackComment,
  buildFeedbackFormUrl,
  canReportToday,
  inferFeedbackIssue,
  markReportedToday,
  sanitizePageUrl,
  tabulaVersion,
} from '../../services/feedback-service';
import { ocrCanvasCaptures } from '../../services/ocr-service';
import {
  DEFAULT_PREFERENCES,
  KIND_LABELS,
  type CanvasCapture,
  type ColumnSelection,
  type DetectedDataset,
  type ExportPreferences,
  type ScanResult,
} from '../../types/table';

const PREFS_KEY = 'tabula.preferences';
const HOOK_SCRIPT_ID = 'tabula-canvas-hook';

export default function App() {
  const [status, setStatus] = useState('Escaneando la página…');
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [columnsById, setColumnsById] = useState<Record<string, ColumnSelection[]>>({});
  const [preferences, setPreferences] = useState<ExportPreferences>(DEFAULT_PREFERENCES);
  const [prefsReady, setPrefsReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pageUrl, setPageUrl] = useState('');
  const [scanDone, setScanDone] = useState(false);
  const [alreadyReported, setAlreadyReported] = useState(false);

  const selected = useMemo(
    () => scan?.datasets.find((dataset) => dataset.id === selectedId) ?? null,
    [scan, selectedId],
  );
  const columns = selected ? columnsById[selected.id] ?? defaultColumns(selected) : [];
  const canExport = Boolean(selected && columns.some((column) => column.enabled));
  const reportUrl = sanitizePageUrl(pageUrl || scan?.pageUrl);
  const showFeedback = scanDone && Boolean(reportUrl);
  const feedbackProminent = Boolean(error || !scan?.datasets.length || scan?.needsReload);

  useEffect(() => {
    void restorePreferences();
    void runScan();
  }, []);

  useEffect(() => {
    if (!prefsReady) return;
    void browser.storage.local.set({ [PREFS_KEY]: preferences });
  }, [preferences, prefsReady]);

  useEffect(() => {
    if (!selectedId) return;
    void withActiveTab(async (tabId) => {
      await browser.tabs.sendMessage(tabId, {
        type: 'TABULA_HIGHLIGHT',
        datasetId: selectedId,
      });
    });
  }, [selectedId]);

  async function restorePreferences() {
    const stored = await browser.storage.local.get(PREFS_KEY);
    const saved = stored[PREFS_KEY] as ExportPreferences | undefined;
    if (saved) setPreferences({ ...DEFAULT_PREFERENCES, ...saved });
    setPrefsReady(true);
  }

  async function runScan() {
    setError(null);
    setNotice(null);
    setScanDone(false);
    setStatus('Escaneando la página…');

    try {
      const result = await withActiveTab(async (tabId, tabUrl) => {
        setPageUrl(tabUrl);
        await armCanvasHook(tabId);
        await ensureContentScript(tabId);
        return (await browser.tabs.sendMessage(tabId, {
          type: 'TABULA_SCAN',
        })) as ScanResult;
      });

      if (result.canvasCaptures.length > 0) {
        setStatus('Leyendo canvas…');
      }
      const enriched = await enrichCanvasScan(result);
      setScan(enriched);
      const nextColumns: Record<string, ColumnSelection[]> = {};
      enriched.datasets.forEach((dataset) => {
        nextColumns[dataset.id] = defaultColumns(dataset);
      });
      setColumnsById(nextColumns);
      setSelectedId(enriched.datasets[0]?.id ?? null);
      setStatus(
        enriched.datasets.length
          ? `${enriched.datasets.length} conjunto${enriched.datasets.length === 1 ? '' : 's'} detectado${enriched.datasets.length === 1 ? '' : 's'}`
          : enriched.needsReload
            ? 'Canvas pendiente de recarga'
            : 'Sin datos estructurados',
      );
    } catch (cause) {
      setScan(null);
      setSelectedId(null);
      setError(
        cause instanceof Error
          ? cause.message
          : 'No se pudo leer esta página. Prueba en una web http(s) o en un HTML servido en local.',
      );
      setStatus('Error al escanear');
    } finally {
      setScanDone(true);
    }
  }

  useEffect(() => {
    if (!scanDone || !reportUrl) {
      setAlreadyReported(false);
      return;
    }
    void canReportToday(reportUrl).then((allowed) => setAlreadyReported(!allowed));
  }, [scanDone, reportUrl]);

  async function handleCopy() {
    if (!selected) return;
    await copyDelimited(selected, columns, preferences);
    setNotice('Copiado al portapapeles. Pégalo en Excel o Sheets.');
  }

  function handleDownload() {
    if (!selected || !scan) return;
    downloadPayload(buildExport(selected, columns, preferences, scan.pageTitle));
    setNotice('Descarga iniciada.');
  }

  async function handleDownloadAll() {
    if (!scan) return;
    const payload = await buildZipExport(
      scan.datasets.map((dataset) => ({
        dataset,
        columns: columnsById[dataset.id] ?? defaultColumns(dataset),
      })),
      preferences,
      scan.pageTitle,
    );
    downloadPayload(payload);
    setNotice('ZIP con todos los conjuntos descargado.');
  }

  async function handleReload() {
    await withActiveTab(async (tabId) => {
      await browser.tabs.reload(tabId);
    });
    window.close();
  }

  async function handleFeedback() {
    if (!reportUrl) return;
    const allowed = await canReportToday(reportUrl);
    if (!allowed) {
      setAlreadyReported(true);
      return;
    }

    const formUrl = buildFeedbackFormUrl({
      pageUrl: reportUrl,
      issue: inferFeedbackIssue(scan, error),
      comment: buildFeedbackComment(scan, error),
      version: tabulaVersion(),
    });
    await markReportedToday(reportUrl);
    setAlreadyReported(true);
    await browser.tabs.create({ url: formUrl });
  }

  return (
    <main className="app">
      <header className="top">
        <div>
          <p className="eyebrow">Tabula</p>
          <h1>Datos visibles a hoja de cálculo</h1>
        </div>
        <button type="button" onClick={() => void runScan()}>
          Reescanear
        </button>
      </header>

      <p className="status">{status}</p>
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner ok">{notice}</p> : null}

      {scan?.needsReload ? (
        <div className="banner warn reload-banner">
          <p>Por favor recarga la página.</p>
          <button type="button" className="primary" onClick={() => void handleReload()}>
            Recargar página
          </button>
        </div>
      ) : null}

      {scan?.pageWarnings.map((warning) => (
        <p key={warning} className="banner warn">
          {warning}
        </p>
      ))}

      {scan?.datasets.length ? (
        <section className="dataset-list">
          {scan.datasets.map((dataset) => (
            <DatasetButton
              key={dataset.id}
              dataset={dataset}
              active={dataset.id === selectedId}
              onSelect={() => setSelectedId(dataset.id)}
            />
          ))}
        </section>
      ) : null}

      {selected ? (
        <>
          {selected.warnings.map((warning) => (
            <p key={warning} className="banner warn">
              {warning}
            </p>
          ))}

          <section>
            <h2>Columnas</h2>
            <ColumnSelector
              columns={columns}
              onChange={(next) =>
                setColumnsById((current) => ({ ...current, [selected.id]: next }))
              }
            />
          </section>

          <section>
            <h2>Vista previa</h2>
            <TablePreview dataset={selected} columns={columns} />
          </section>

          <section>
            <h2>Exportar</h2>
            <ExportOptions
              preferences={preferences}
              canExport={canExport}
              datasetCount={scan?.datasets.length ?? 0}
              onChange={setPreferences}
              onCopy={() => void handleCopy()}
              onDownload={handleDownload}
              onDownloadAll={() => void handleDownloadAll()}
            />
          </section>
        </>
      ) : null}

      {showFeedback ? (
        <FeedbackLink
          prominent={feedbackProminent}
          alreadyReported={alreadyReported}
          disabled={!scanDone}
          onReport={() => void handleFeedback()}
        />
      ) : null}
    </main>
  );
}

function DatasetButton({
  dataset,
  active,
  onSelect,
}: {
  dataset: DetectedDataset;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`dataset ${active ? 'active' : ''}`}
      onClick={onSelect}
    >
      <span className="kind">{KIND_LABELS[dataset.kind]}</span>
      <strong>{dataset.label}</strong>
      <span>
        {dataset.rows.length} filas · {dataset.headers.length} columnas
      </span>
    </button>
  );
}

async function withActiveTab<T>(
  work: (tabId: number, tabUrl: string) => Promise<T>,
): Promise<T> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('No hay una pestaña activa.');
  if (!tab.url || /^(chrome|edge|about|chrome-extension):/i.test(tab.url)) {
    throw new Error('Esta página del navegador no se puede escanear.');
  }
  return work(tab.id, tab.url);
}

async function ensureContentScript(tabId: number): Promise<void> {
  try {
    await browser.tabs.sendMessage(tabId, { type: 'TABULA_PING' });
  } catch {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ['/content-scripts/content.js'],
    });
  }
}

async function armCanvasHook(tabId: number): Promise<void> {
  try {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ['/canvas-hook.js'],
      world: 'MAIN',
    });
  } catch {
    // Algunas páginas restringidas no admiten inyección.
  }

  try {
    await browser.scripting.registerContentScripts([
      {
        id: HOOK_SCRIPT_ID,
        matches: ['<all_urls>'],
        js: ['canvas-hook.js'],
        runAt: 'document_start',
        world: 'MAIN',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    // El hook ya estaba registrado.
  }
}

async function enrichCanvasScan(result: ScanResult): Promise<ScanResult> {
  if (!result.canvasCaptures.length) return result;

  const captures = await hydrateCaptures(result.canvasCaptures);

  try {
    const ocrDatasets = await ocrCanvasCaptures(captures);
    if (ocrDatasets.length === 0) {
      return unreadCanvasResult(result, captures, [
        ...result.pageWarnings,
        'No se pudo leer el canvas. Por favor recarga la página.',
      ]);
    }

    const datasets = [...result.datasets, ...ocrDatasets].sort(
      (a, b) => b.confidence - a.confidence || b.rows.length - a.rows.length,
    );
    return {
      ...result,
      datasets,
      canvasCaptures: captures,
    };
  } catch {
    return unreadCanvasResult(result, captures, [
      ...result.pageWarnings,
      'El OCR del canvas no pudo ejecutarse. Por favor recarga la página.',
    ]);
  }
}

function unreadCanvasResult(
  result: ScanResult,
  captures: CanvasCapture[],
  pageWarnings: string[],
): ScanResult {
  return {
    ...result,
    canvasCaptures: captures,
    needsReload: true,
    pageWarnings,
  };
}

async function hydrateCaptures(captures: CanvasCapture[]): Promise<CanvasCapture[]> {
  if (!captures.some((capture) => capture.tainted || !capture.dataUrl)) {
    return captures;
  }

  try {
    const response = (await browser.runtime.sendMessage({
      type: 'TABULA_CAPTURE_TAB',
    })) as { dataUrl?: string };
    if (!response.dataUrl) return captures;
    return captures.map((capture) =>
      capture.dataUrl
        ? capture
        : { ...capture, dataUrl: response.dataUrl ?? null, tainted: false },
    );
  } catch {
    return captures;
  }
}
