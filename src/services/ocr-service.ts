import { createWorker, PSM } from 'tesseract.js';
import type { CanvasCapture, DetectedDataset } from '../types/table';
import { marksToMatrix, type TextMark } from './canvas-grid';

export async function ocrCanvasCaptures(
  captures: CanvasCapture[],
): Promise<DetectedDataset[]> {
  const readable = captures.filter((capture) => capture.dataUrl);
  if (readable.length === 0) return [];

  const extensionUrl = (path: string) =>
    (browser.runtime.getURL as (value: string) => string)(path);

  const worker = await createWorker('spa+eng', 1, {
    workerPath: extensionUrl('/tesseract/worker.min.js'),
    corePath: extensionUrl('/tesseract/core'),
    langPath: extensionUrl('/tesseract/lang'),
    workerBlobURL: false,
    gzip: true,
    cacheMethod: 'none',
  });

  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const datasets: DetectedDataset[] = [];
    for (const capture of readable) {
      const result = await worker.recognize(capture.dataUrl!, {}, { text: true, blocks: true });
      const marks = wordsToMarks(wordsFromBlocks(result.data.blocks));
      const matrix = marksToMatrix(marks);
      if (!matrix) continue;
      datasets.push({
        id: `${capture.id}-ocr`,
        kind: 'canvas',
        label: `${capture.label} · OCR`,
        headers: matrix.headers,
        rows: matrix.rows,
        warnings: [
          'Extracción aproximada por OCR. Recarga la página para intentar una lectura exacta del canvas.',
        ],
        confidence: 0.55,
      });
    }
    return datasets;
  } finally {
    await worker.terminate();
  }
}

function wordsFromBlocks(
  blocks: Array<{
    paragraphs?: Array<{
      lines?: Array<{
        words?: Array<{ text?: string; bbox?: { x0: number; y0: number; x1: number; y1: number } }>;
      }>;
    }>;
  }> | null,
): Array<{ text?: string; bbox?: { x0: number; y0: number; x1: number; y1: number } }> {
  return (blocks ?? []).flatMap((block) =>
    (block.paragraphs ?? []).flatMap((paragraph) =>
      (paragraph.lines ?? []).flatMap((line) => line.words ?? []),
    ),
  );
}

function wordsToMarks(
  words: Array<{ text?: string; bbox?: { x0: number; y0: number; x1: number; y1: number } }>,
): TextMark[] {
  return words
    .map((word) => ({
      text: word.text ?? '',
      x: word.bbox?.x0 ?? 0,
      y: word.bbox ? (word.bbox.y0 + word.bbox.y1) / 2 : 0,
    }))
    .filter((mark) => mark.text.trim().length > 0);
}
