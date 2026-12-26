import { cpSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(root, 'public/tesseract');

mkdirSync(resolve(target, 'core'), { recursive: true });
mkdirSync(resolve(target, 'lang'), { recursive: true });

cpSync(
  resolve(root, 'node_modules/tesseract.js/dist/worker.min.js'),
  resolve(target, 'worker.min.js'),
);
cpSync(resolve(root, 'node_modules/tesseract.js-core'), resolve(target, 'core'), {
  recursive: true,
});
cpSync(
  resolve(root, 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'),
  resolve(target, 'lang/eng.traineddata.gz'),
);
cpSync(
  resolve(root, 'node_modules/@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz'),
  resolve(target, 'lang/spa.traineddata.gz'),
);
