import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { config } from '../config.js';
import { SAMPLE_SOFTWARE_CASES } from '../data/samples.js';
import { safeSlug, validateDocInput } from '../middleware/sanitize.js';
import { buildHtmlExport, buildMarkdownDocument } from './exporter.js';
import { runDocumentationPipeline } from './pipeline.js';

/**
 * Parse a simple RFC-4180 style CSV string into objects using the header row.
 */
export function parseCsvRecords(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0];
  return rows.slice(1).map((cols) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

/**
 * Parse an uploaded .xlsx Excel sheet into batch software description records.
 */
export async function parseExcelBatchBuffer(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const sheet = wb.worksheets[0];
  if (!sheet || sheet.rowCount < 2) {
    throw new Error('Excel sheet must contain a header row and at least one data row.');
  }

  const headers = [];
  sheet.getRow(1).eachCell((cell, colNum) => {
    headers[colNum] = String(cell.value ?? '').trim();
  });

  const records = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj = {};
    let hasValue = false;
    headers.forEach((h, colNum) => {
      if (!h) return;
      const val = row.getCell(colNum).value;
      const str = val && typeof val === 'object' && 'text' in val ? String(val.text) : String(val ?? '');
      if (str.trim()) hasValue = true;
      obj[h] = str.trim();
    });
    if (hasValue) records.push(obj);
  });

  return records;
}

/**
 * Build a sample .xlsx batch template buffer for download.
 */
export async function buildSampleExcelBatchBuffer() {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Batch_Inputs');
  sheet.columns = [
    { header: 'softwareName', key: 'softwareName', width: 22 },
    { header: 'keyFeatures', key: 'keyFeatures', width: 45 },
    { header: 'technicalDetails', key: 'technicalDetails', width: 55 },
    { header: 'targetAudience', key: 'targetAudience', width: 16 },
    { header: 'docFormat', key: 'docFormat', width: 20 },
    { header: 'detailLevel', key: 'detailLevel', width: 15 },
    { header: 'tone', key: 'tone', width: 14 },
  ];
  sheet.getRow(1).font = { bold: true };
  for (const s of SAMPLE_SOFTWARE_CASES.slice(0, 2)) {
    sheet.addRow({
      softwareName: s.softwareName,
      keyFeatures: s.keyFeatures.join('; '),
      technicalDetails: s.technicalDetails,
      targetAudience: s.targetAudience,
      docFormat: s.docFormat,
      detailLevel: s.detailLevel,
      tone: s.tone,
    });
  }
  return wb.xlsx.writeBuffer();
}

/**
 * Parse uploaded JSON or CSV batch payload into normalized input entries.
 */
export function parseBatchPayload(rawText, filename = 'batch.json') {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv') || (!rawText.trim().startsWith('[') && !rawText.trim().startsWith('{'))) {
    return parseCsvRecords(rawText);
  }
  const parsed = JSON.parse(rawText);
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed.items)) return parsed.items;
  throw new Error('JSON batch file must be an array of software objects (or { items: [...] }).');
}

/**
 * Process a batch of software descriptions concurrently (pool size 3),
 * saving outputs to /generated and History DB with optional progress callback.
 */
export async function processBatchItems(rawItems, { concurrency = 3, onProgress } = {}) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Batch file contains no software items.');
  }

  const batchId = `batch-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const batchDir = path.join(config.paths.generated, batchId);
  await fs.mkdir(batchDir, { recursive: true });

  const results = new Array(rawItems.length);
  let nextIndex = 0;
  let completedCount = 0;

  const notify = (payload) => {
    if (typeof onProgress === 'function') onProgress(payload);
  };

  async function worker() {
    while (nextIndex < rawItems.length) {
      const i = nextIndex++;
      const raw = rawItems[i];
      const label = raw.softwareName || `Item #${i + 1}`;
      notify({
        index: i,
        total: rawItems.length,
        completed: completedCount,
        softwareName: label,
        status: 'running',
      });

      const check = validateDocInput(raw);
      if (!check.valid) {
        const failed = {
          index: i,
          softwareName: label,
          status: 'failed',
          errors: check.errors,
        };
        results[i] = failed;
        completedCount++;
        notify({
          index: i,
          total: rawItems.length,
          completed: completedCount,
          softwareName: label,
          status: 'failed',
        });
        continue;
      }

      try {
        const doc = await runDocumentationPipeline(check.data, { persist: true });
        const slug = `${String(i + 1).padStart(2, '0')}-${safeSlug(doc.input.softwareName)}`;

        const mdPath = path.join(batchDir, `${slug}.md`);
        const htmlPath = path.join(batchDir, `${slug}.html`);
        const jsonPath = path.join(batchDir, `${slug}.json`);

        await Promise.all([
          fs.writeFile(mdPath, buildMarkdownDocument(doc), 'utf8'),
          fs.writeFile(htmlPath, buildHtmlExport(doc), 'utf8'),
          fs.writeFile(jsonPath, JSON.stringify(doc, null, 2), 'utf8'),
        ]);

        const completedItem = {
          index: i,
          id: doc.id,
          softwareName: doc.input.softwareName,
          status: 'completed',
          accuracyScore: doc.verification.accuracyScore,
          files: [
            path.relative(config.paths.root, mdPath),
            path.relative(config.paths.root, htmlPath),
            path.relative(config.paths.root, jsonPath),
          ],
        };
        results[i] = completedItem;
        completedCount++;
        notify({
          index: i,
          total: rawItems.length,
          completed: completedCount,
          softwareName: doc.input.softwareName,
          status: 'completed',
          accuracyScore: doc.verification.accuracyScore,
        });
      } catch (err) {
        const failed = {
          index: i,
          softwareName: label,
          status: 'failed',
          errors: [err.message || 'Pipeline execution failed.'],
        };
        results[i] = failed;
        completedCount++;
        notify({
          index: i,
          total: rawItems.length,
          completed: completedCount,
          softwareName: label,
          status: 'failed',
        });
      }
    }
  }

  const workerCount = Math.min(concurrency, rawItems.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return {
    batchId,
    outputDirectory: path.relative(config.paths.root, batchDir),
    total: rawItems.length,
    succeeded: results.filter((r) => r.status === 'completed').length,
    failed: results.filter((r) => r.status === 'failed').length,
    results,
  };
}
