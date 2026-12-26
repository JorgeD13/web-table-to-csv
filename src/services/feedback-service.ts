import type { ScanResult } from '../types/table';

export const FEEDBACK_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSdcoC6G66v1KlAPfEN7iyz1stzhc4rOf0QG3nmgsB4AjIlJrQ/viewform';

const FEEDBACK_KEY = 'tabula.feedbackReports';
const COMMENT_LIMIT = 200;

const FORM_ENTRIES = {
  page: 'entry.871704018',
  issue: 'entry.864489077',
  comment: 'entry.1195120114',
  version: 'entry.784133409',
} as const;

export type FeedbackIssue =
  | 'No detectó ninguna tabla'
  | 'Detectó datos incorrectos'
  | 'El canvas no se leyó';

export interface FeedbackDraft {
  pageUrl: string;
  issue: FeedbackIssue;
  comment: string;
  version: string;
}

interface FeedbackReports {
  [pageUrl: string]: string;
}

export function sanitizePageUrl(raw: string | undefined | null): string {
  if (!raw) return '';

  try {
    const url = new URL(raw);
    if (/^(chrome|edge|about|chrome-extension):$/i.test(url.protocol)) {
      return '';
    }
    url.search = '';
    url.hash = '';
    url.username = '';
    url.password = '';
    return url.toString();
  } catch {
    return (raw.split('?')[0] ?? '').split('#')[0] ?? '';
  }
}

export function inferFeedbackIssue(
  scan: ScanResult | null,
  error: string | null,
): FeedbackIssue {
  if (scan?.needsReload || scan?.canvasCaptures.length) {
    return 'El canvas no se leyó';
  }
  if (error || !scan || scan.datasets.length === 0) {
    return 'No detectó ninguna tabla';
  }
  return 'Detectó datos incorrectos';
}

export function buildFeedbackComment(
  scan: ScanResult | null,
  error: string | null,
): string {
  const parts: string[] = [];

  if (error) parts.push(`Error: ${error}`);
  if (scan) {
    parts.push(
      `${scan.datasets.length} conjunto${scan.datasets.length === 1 ? '' : 's'} detectado${scan.datasets.length === 1 ? '' : 's'}`,
    );
    if (scan.needsReload) parts.push('canvas pendiente de recarga');
    const firstWarning = scan.pageWarnings[0];
    if (firstWarning) parts.push(firstWarning);
  }

  return parts.join('. ').slice(0, COMMENT_LIMIT);
}

export function buildFeedbackFormUrl(draft: FeedbackDraft): string {
  const params = new URLSearchParams({
    usp: 'pp_url',
    [FORM_ENTRIES.page]: draft.pageUrl,
    [FORM_ENTRIES.issue]: draft.issue,
    [FORM_ENTRIES.comment]: draft.comment.slice(0, COMMENT_LIMIT),
    [FORM_ENTRIES.version]: draft.version,
  });
  return `${FEEDBACK_FORM_URL}?${params.toString()}`;
}

export function tabulaVersion(): string {
  return browser.runtime.getManifest().version;
}

export async function canReportToday(pageUrl: string): Promise<boolean> {
  if (!pageUrl) return false;
  const reports = await readReports();
  return reports[pageUrl] !== todayKey();
}

export async function markReportedToday(pageUrl: string): Promise<void> {
  const reports = pruneReports(await readReports());
  reports[pageUrl] = todayKey();
  await browser.storage.local.set({ [FEEDBACK_KEY]: reports });
}

async function readReports(): Promise<FeedbackReports> {
  const stored = await browser.storage.local.get(FEEDBACK_KEY);
  const reports = stored[FEEDBACK_KEY];
  if (!reports || typeof reports !== 'object') return {};
  return reports as FeedbackReports;
}

function pruneReports(reports: FeedbackReports): FeedbackReports {
  const today = todayKey();
  return Object.fromEntries(
    Object.entries(reports).filter(([, date]) => date === today),
  );
}

function todayKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}
