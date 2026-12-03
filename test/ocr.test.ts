import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readImageText, stopOcr } from '../src/core/ocr';
import { parseSignature } from '../src/core/signature';

// test/fixtures/signature-picture.png is a made-up signature drawn as a picture (logo, icons).
// The screen enlarges pictures before reading them; this test does the same with a pre-enlarged copy
// made by the browser check, or reads the original if that is all there is.
const file = path.join(__dirname, 'fixtures', 'signature-picture@3x.png');

afterAll(() => stopOcr());

describe('signature picture (OCR)', () => {
  it('reads the text and fills the fields', async () => {
    const dataUrl = `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
    const text = await readImageText(dataUrl);
    const s = parseSignature(text);
    expect(s).toMatchObject({
      name: 'Nora Pike', first_name: 'Nora', last_name: 'Pike', title: 'Plant Engineer',
      office_phone: '614-555-0148', email: 'npike@wrenmolding-example.com', website: 'WrenMolding-Example.com',
      company: 'Wren Molding Example',
    });
  }, 60000);

  it('refuses something that is not a picture', async () => {
    await expect(readImageText('data:text/plain;base64,aGVsbG8=')).rejects.toThrow(/not a picture/);
  });
});

describe('packaging of the picture reader', () => {
  it('unpacks tesseract.js and every package it needs from app.asar', async () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    const { OCR_PACKAGES } = await import('../src/core/ocr');
    // Every package tesseract.js loads, found from its package.json files (so a new dependency is caught)
    const seen = new Set<string>();
    const walk = (name: string) => {
      if (seen.has(name)) return;
      seen.add(name);
      const pj = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'node_modules', name, 'package.json'), 'utf8'));
      for (const d of Object.keys(pj.dependencies ?? {})) walk(d);
    };
    walk('tesseract.js');
    expect([...seen].sort()).toEqual([...OCR_PACKAGES].sort());
    for (const p of OCR_PACKAGES) expect(pkg.build.asarUnpack).toContain(`node_modules/${p}/**`);
    expect(pkg.build.asarUnpack).toContain('node_modules/@tesseract.js-data/eng/4.0.0_best_int/**');
  });
});

describe('picture reader inside Electron', () => {
  it('reads a picture when the worker believes it runs in Electron (the 0.1.1 hang)', async () => {
    await stopOcr();
    process.env.CONTACTS_OCR_WORKER = path.join(__dirname, 'fixtures', 'electron-like-ocr-worker.js');
    try {
      const dataUrl = `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
      expect(parseSignature(await readImageText(dataUrl)).name).toBe('Nora Pike');
    } finally {
      delete process.env.CONTACTS_OCR_WORKER;
      await stopOcr();
    }
  }, 90000);
});
