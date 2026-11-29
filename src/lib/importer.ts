// Bestanden (PDF's, zip, mappen) inlezen en groeperen tot matchen.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';
import { readPdf } from '../parser/pdf.ts';
import { parseReport } from '../parser/reports.ts';
import { parseDvw, decodeDvw } from '../parser/dvw.ts';
import type { ParsedReport } from '../model/types.ts';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface ImportItem { name: string; data: Uint8Array }
export interface ImportResult { name: string; reports?: ParsedReport[]; error?: string }

export async function expandFiles(files: File[]): Promise<ImportItem[]> {
  const out: ImportItem[] = [];
  for (const f of files) {
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    if (/\.zip$/i.test(f.name)) {
      const zip = await JSZip.loadAsync(await f.arrayBuffer());
      for (const entry of Object.values(zip.files)) {
        if (entry.dir || !/\.(pdf|dvw)$/i.test(entry.name) || /__MACOSX/.test(entry.name)) continue;
        out.push({ name: entry.name, data: await entry.async('uint8array') });
      }
    } else if (/\.(pdf|dvw)$/i.test(f.name)) {
      out.push({ name: path, data: new Uint8Array(await f.arrayBuffer()) });
    }
  }
  // de legende bevat geen data
  return out.filter(i => !/Legende/i.test(i.name));
}

export async function parseItems(items: ImportItem[], onProgress?: (done: number, total: number, name: string) => void): Promise<ImportResult[]> {
  const res: ImportResult[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    onProgress?.(i, items.length, it.name);
    await new Promise(r => setTimeout(r, 0)); // UI laten ademen
    try {
      const file = it.name.split('/').pop();
      if (/\.dvw$/i.test(it.name)) res.push({ name: it.name, reports: parseDvw(decodeDvw(it.data), file) });
      else res.push({ name: it.name, reports: [parseReport(await readPdf(pdfjs as never, it.data), file)] });
    } catch (e) {
      res.push({ name: it.name, error: e instanceof Error ? e.message : String(e) });
    }
  }
  onProgress?.(items.length, items.length, '');
  return res;
}

