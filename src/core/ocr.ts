// Reads the text in a picture of an email signature (OCR), on this computer: no internet, no account.
// Uses Tesseract (tesseract.js) with the English data shipped in the app (@tesseract.js-data/eng).
// The screen enlarges small pictures before sending them (OCR reads small text badly).
//
// Packaging: Tesseract runs in a worker thread, which cannot load files from inside app.asar, so
// tesseract.js, everything it needs, and the English data are unpacked next to it (asarUnpack in
// package.json; the list is OCR_PACKAGES below and is checked by test/ocr.test.ts).
//
// Language data: inside Electron, tesseract.js treats a language folder as a web address and tries to
// download from it, which never finishes (0.1.1). So the English data is copied into a folder that is
// given to Tesseract as its cache: the cache is always read straight from disk.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorker, type Worker } from 'tesseract.js';
import { UserError } from './errors';

/** tesseract.js and all the packages it loads (they must all be in asarUnpack). */
export const OCR_PACKAGES = [
  'tesseract.js', 'tesseract.js-core', 'bmp-js', 'idb-keyval', 'is-electron', 'is-url', 'node-fetch', 'whatwg-url',
  'tr46', 'webidl-conversions', 'opencollective-postinstall', 'regenerator-runtime', 'wasm-feature-detect', 'zlibjs',
];

let worker: Promise<Worker> | null = null;

/** Longest wait for Tesseract to start or to read one picture before giving up with a message. */
const TIME_LIMIT_MS = 60_000;

function withTimeLimit<T>(p: Promise<T>, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const limit = new Promise<never>((_r, reject) => {
    timer = setTimeout(() => reject(new UserError(`${what} took too long, so it was stopped. Please report this.`)), TIME_LIMIT_MS);
  });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

/** Puts the English data where Tesseract's cache looks for it ("<folder>/eng.traineddata"), once. */
function languageCache(source: string): string {
  const dir = path.join(os.tmpdir(), 'contacts-ocr');
  const target = path.join(dir, 'eng.traineddata'); // gzipped data under the cache name: Tesseract unzips it
  const size = fs.statSync(source).size;
  if (!fs.existsSync(target) || fs.statSync(target).size !== size) {
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(source, `${target}.tmp`);
    fs.renameSync(`${target}.tmp`, target);
  }
  return dir;
}

/** In the installed app, the unpacked copy of a file inside app.asar. */
const unpacked = (p: string) => p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

/**
 * Checks that the worker thread will be able to load what it needs from where it runs. A worker that
 * fails to load crashes the whole app (tesseract.js does not catch it), so this runs first.
 */
function checkWorkerFiles(workerPath: string): void {
  const missing = OCR_PACKAGES.filter((p) => {
    try {
      require.resolve(`${p}/package.json`, { paths: [path.dirname(workerPath)] });
      return false;
    } catch {
      return true;
    }
  });
  if (missing.length) {
    throw new UserError(`Reading pictures is not available in this installation (missing: ${missing.join(', ')}). Please report this.`);
  }
}

function getWorker(): Promise<Worker> {
  if (!worker) {
    const data = unpacked(require.resolve('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'));
    // Test hook: CONTACTS_OCR_WORKER runs the worker as it runs inside Electron (test/fixtures)
    const workerPath = process.env.CONTACTS_OCR_WORKER || unpacked(require.resolve('tesseract.js/src/worker-script/node/index.js'));
    let cachePath: string;
    try {
      checkWorkerFiles(workerPath);
      cachePath = languageCache(data);
    } catch (err) {
      return Promise.reject(err instanceof UserError ? err : new UserError(`Reading pictures could not start (${err instanceof Error ? err.message : String(err)}).`));
    }
    let created: Worker | null = null;
    const start = createWorker('eng', 1, {
      cachePath,
      cacheMethod: 'readOnly', // read the data from cachePath, never download, never write
      langPath: cachePath,
      gzip: true,
      workerPath,
      // Without this, a failed job throws inside tesseract.js instead of rejecting the call
      errorHandler: (e: unknown) => console.error('OCR error', e),
    }).then((w) => (created = w));
    worker = withTimeLimit(start, 'Starting the picture reader').catch((err) => {
      worker = null;
      void start.then((w) => w.terminate()).catch(() => {});
      if (created) void created.terminate().catch(() => {});
      throw err instanceof UserError ? err : new UserError(`The picture could not be read (${err instanceof Error ? err.message : String(err)}).`);
    });
  }
  return worker;
}

/** A picture as a data: URL (PNG or JPEG) → the text in it, one line per line. */
export async function readImageText(dataUrl: string): Promise<string> {
  const m = /^data:image\/(png|jpe?g|gif|bmp|webp);base64,(.+)$/i.exec(dataUrl);
  if (!m) throw new UserError('That is not a picture. Copy the signature picture (or save it as a file) and try again.');
  const image = Buffer.from(m[2], 'base64');
  if (image.length > 15_000_000) throw new UserError('That picture is too large to read.');
  const w = await getWorker();
  try {
    const { data } = await withTimeLimit(w.recognize(image), 'Reading the picture');
    return data.text.replace(/\n{2,}/g, '\n').trim();
  } catch (err) {
    // Start afresh next time (the worker may be stuck)
    worker = null;
    void w.terminate().catch(() => {});
    throw err instanceof UserError ? err : new UserError(`The picture could not be read (${err instanceof Error ? err.message : String(err)}).`);
  }
}

/** Stops the OCR worker (when the app closes). */
export async function stopOcr(): Promise<void> {
  if (worker) await (await worker.catch(() => null))?.terminate().catch(() => {});
  worker = null;
}
