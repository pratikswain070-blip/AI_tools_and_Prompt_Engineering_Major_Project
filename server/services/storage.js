import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { config } from '../config.js';
import {
  deleteDocumentFromGoogleSheet,
  getGoogleSheetStatus,
  syncDocumentToGoogleSheet,
} from './googleSheets.js';

const EXCEL_CELL_LIMIT = 32000;
let writeQueue = Promise.resolve();

const DOC_COLUMNS = [
  { header: 'ID', key: 'id', width: 38 },
  { header: 'CreatedAt', key: 'createdAt', width: 24 },
  { header: 'UpdatedAt', key: 'updatedAt', width: 24 },
  { header: 'SoftwareName', key: 'softwareName', width: 22 },
  { header: 'KeyFeatures', key: 'keyFeatures', width: 42 },
  { header: 'TechnicalDetails', key: 'technicalDetails', width: 50 },
  { header: 'TargetAudience', key: 'targetAudience', width: 16 },
  { header: 'DocFormat', key: 'docFormat', width: 20 },
  { header: 'DetailLevel', key: 'detailLevel', width: 15 },
  { header: 'Tone', key: 'tone', width: 14 },
  { header: 'Strategy', key: 'strategy', width: 10 },
  { header: 'AccuracyScore', key: 'accuracyScore', width: 15 },
  { header: 'Model', key: 'model', width: 26 },
  { header: 'TotalDurationMs', key: 'totalDurationMs', width: 16 },
  { header: 'VerificationSummary', key: 'verificationSummary', width: 45 },
  { header: 'TechnicalDoc', key: 'technicalDoc', width: 55 },
  { header: 'UserGuideDoc', key: 'userGuideDoc', width: 55 },
  { header: 'FaqDoc', key: 'faqDoc', width: 55 },
  { header: 'AssembledDoc', key: 'assembledDoc', width: 60 },
  { header: 'SourceOfTruthJSON', key: 'sourceOfTruthJson', width: 48 },
  { header: 'VerificationJSON', key: 'verificationJson', width: 48 },
  { header: 'MetadataJSON', key: 'metadataJson', width: 36 },
];

const VERIFY_COLUMNS = [
  { header: 'DocumentID', key: 'id', width: 38 },
  { header: 'Timestamp', key: 'createdAt', width: 24 },
  { header: 'SoftwareName', key: 'softwareName', width: 22 },
  { header: 'DocFormat', key: 'docFormat', width: 20 },
  { header: 'TargetAudience', key: 'targetAudience', width: 16 },
  { header: 'DetailLevel', key: 'detailLevel', width: 15 },
  { header: 'Tone', key: 'tone', width: 14 },
  { header: 'Strategy', key: 'strategy', width: 10 },
  { header: 'AccuracyScore', key: 'accuracyScore', width: 15 },
  { header: 'Status', key: 'status', width: 18 },
  { header: 'VerifiedClaims', key: 'supportedCount', width: 15 },
  { header: 'UnclearClaims', key: 'unclearCount', width: 15 },
  { header: 'UnsupportedClaims', key: 'unsupportedCount', width: 18 },
  { header: 'MissingFeatures', key: 'missingCount', width: 16 },
  { header: 'AuditSummary', key: 'auditSummary', width: 50 },
];

function capCell(val) {
  const s = String(val ?? '');
  return s.length > EXCEL_CELL_LIMIT ? `${s.slice(0, EXCEL_CELL_LIMIT - 15)}\n...[truncated]` : s;
}

function safeJsonParse(str, fallback) {
  if (!str || typeof str !== 'string') return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function styleHeaderRow(sheet) {
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFF9F8F6' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF26201C' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFD9CFC7' } },
    };
  });
}

function rowToDocument(row) {
  const get = (colName) => {
    const val = row.getCell(colName).value;
    if (val && typeof val === 'object' && 'text' in val) return String(val.text);
    return val ?? '';
  };

  const id = String(get('id') || '').trim();
  if (!id) return null;

  const featuresStr = String(get('keyFeatures') || '');
  const keyFeatures = featuresStr
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean);

  const scoreVal = Number(get('accuracyScore'));
  const verification = safeJsonParse(String(get('verificationJson') || ''), {
    accuracyScore: Number.isFinite(scoreVal) ? scoreVal : 0,
    summary: String(get('verificationSummary') || ''),
    supportedClaims: [],
    unclearClaims: [],
    unsupportedClaims: [],
    missingFeatures: [],
  });

  const metadata = safeJsonParse(String(get('metadataJson') || ''), {
    model: String(get('model') || ''),
    totalDurationMs: Number(get('totalDurationMs')) || 0,
  });

  return {
    id,
    createdAt: String(get('createdAt') || ''),
    updatedAt: String(get('updatedAt') || ''),
    input: {
      softwareName: String(get('softwareName') || ''),
      keyFeatures,
      technicalDetails: String(get('technicalDetails') || ''),
      targetAudience: String(get('targetAudience') || 'Both'),
      docFormat: String(get('docFormat') || 'README'),
      detailLevel: String(get('detailLevel') || 'Intermediate'),
      tone: String(get('tone') || 'Formal'),
      strategy: String(get('strategy') || 'C'),
    },
    sourceOfTruth: safeJsonParse(String(get('sourceOfTruthJson') || ''), {}),
    sections: {
      technical: String(get('technicalDoc') || ''),
      userGuide: String(get('userGuideDoc') || ''),
      faq: String(get('faqDoc') || ''),
      assembled: String(get('assembledDoc') || ''),
    },
    verification,
    metadata,
  };
}

function buildWorkbookFromDocuments(documents) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DocForge AI';
  wb.created = new Date();
  wb.modified = new Date();

  const docsSheet = wb.addWorksheet('Documents');
  docsSheet.columns = DOC_COLUMNS;
  styleHeaderRow(docsSheet);

  const verifySheet = wb.addWorksheet('Verification_Logs');
  verifySheet.columns = VERIFY_COLUMNS;
  styleHeaderRow(verifySheet);

  for (const doc of documents) {
    const score = Number(doc.verification?.accuracyScore ?? 0);
    const status =
      score >= 85 ? 'High Grounding' : score >= 65 ? 'Moderate Review' : 'Hallucination Risk';

    const docRow = docsSheet.addRow({
      id: doc.id,
      createdAt: doc.createdAt || '',
      updatedAt: doc.updatedAt || '',
      softwareName: capCell(doc.input?.softwareName || ''),
      keyFeatures: capCell((doc.input?.keyFeatures || []).join('\n')),
      technicalDetails: capCell(doc.input?.technicalDetails || ''),
      targetAudience: doc.input?.targetAudience || 'Both',
      docFormat: doc.input?.docFormat || 'README',
      detailLevel: doc.input?.detailLevel || 'Intermediate',
      tone: doc.input?.tone || 'Formal',
      strategy: doc.input?.strategy || 'C',
      accuracyScore: score,
      model: doc.metadata?.model || '',
      totalDurationMs: Number(doc.metadata?.totalDurationMs) || 0,
      verificationSummary: capCell(doc.verification?.summary || ''),
      technicalDoc: capCell(doc.sections?.technical || ''),
      userGuideDoc: capCell(doc.sections?.userGuide || ''),
      faqDoc: capCell(doc.sections?.faq || ''),
      assembledDoc: capCell(doc.sections?.assembled || ''),
      sourceOfTruthJson: capCell(JSON.stringify(doc.sourceOfTruth || {})),
      verificationJson: capCell(JSON.stringify(doc.verification || {})),
      metadataJson: capCell(JSON.stringify(doc.metadata || {})),
    });

    const vRow = verifySheet.addRow({
      id: doc.id,
      createdAt: doc.createdAt || '',
      softwareName: capCell(doc.input?.softwareName || ''),
      docFormat: doc.input?.docFormat || 'README',
      targetAudience: doc.input?.targetAudience || 'Both',
      detailLevel: doc.input?.detailLevel || 'Intermediate',
      tone: doc.input?.tone || 'Formal',
      strategy: doc.input?.strategy || 'C',
      accuracyScore: score,
      status,
      supportedCount: doc.verification?.supportedClaims?.length || 0,
      unclearCount: doc.verification?.unclearClaims?.length || 0,
      unsupportedCount: doc.verification?.unsupportedClaims?.length || 0,
      missingCount: doc.verification?.missingFeatures?.length || 0,
      auditSummary: capCell(doc.verification?.summary || ''),
    });

    const scoreFill =
      score >= 85 ? 'FFDCF0E4' : score >= 65 ? 'FFFFF0CC' : 'FFFADDDD';
    const scoreFont =
      score >= 85 ? 'FF134E2F' : score >= 65 ? 'FF69460E' : 'FF7A1A1A';

    for (const r of [docRow, vRow]) {
      const scoreCell = r.getCell('accuracyScore');
      scoreCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: scoreFill } };
      scoreCell.font = { bold: true, color: { argb: scoreFont } };
    }
  }

  return wb;
}

async function ensureExcelDb() {
  await fs.mkdir(path.dirname(config.paths.excelDbFile), { recursive: true });
  try {
    await fs.access(config.paths.excelDbFile);
  } catch {
    // One-time auto-migration from legacy documents.json if present
    let initialDocs = [];
    try {
      const raw = await fs.readFile(config.paths.dbFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.documents)) {
        initialDocs = parsed.documents;
      }
    } catch {
      initialDocs = [];
    }
    const wb = buildWorkbookFromDocuments(initialDocs);
    const tmpFile = `${config.paths.excelDbFile}.${crypto.randomUUID()}.tmp.xlsx`;
    await wb.xlsx.writeFile(tmpFile);
    await fs.rename(tmpFile, config.paths.excelDbFile);
  }
}

async function readDb() {
  await ensureExcelDb();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(config.paths.excelDbFile);
  const sheet = wb.getWorksheet('Documents');
  if (!sheet) return [];

  // Re-attach column keys so row.getCell('key') works reliably after reading from disk
  sheet.columns = DOC_COLUMNS.map((c) => ({ ...c }));

  const documents = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const doc = rowToDocument(row);
    if (doc) documents.push(doc);
  });
  return documents;
}

async function writeDb(documents) {
  await fs.mkdir(path.dirname(config.paths.excelDbFile), { recursive: true });
  const wb = buildWorkbookFromDocuments(documents);
  const tmpFile = `${config.paths.excelDbFile}.${crypto.randomUUID()}.tmp.xlsx`;
  await wb.xlsx.writeFile(tmpFile);
  await fs.rename(tmpFile, config.paths.excelDbFile);
}

function serialized(fn) {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

export function saveDocument(record) {
  return serialized(async () => {
    const documents = await readDb();
    const now = new Date().toISOString();
    const doc = {
      id: record.id || crypto.randomUUID(),
      createdAt: record.createdAt || now,
      updatedAt: now,
      ...record,
    };
    documents.unshift(doc);
    await writeDb(documents);
    await syncDocumentToGoogleSheet(doc);
    return doc;
  });
}

export function updateDocument(id, patch) {
  return serialized(async () => {
    const documents = await readDb();
    const index = documents.findIndex((d) => d.id === id);
    if (index === -1) return null;
    documents[index] = {
      ...documents[index],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await writeDb(documents);
    await syncDocumentToGoogleSheet(documents[index]);
    return documents[index];
  });
}

export async function listDocuments({ search = '', audience = '', format = '' } = {}) {
  const documents = await readDb();
  const q = search.trim().toLowerCase();

  return documents.filter((doc) => {
    if (audience && audience !== 'All' && doc.input?.targetAudience !== audience) {
      return false;
    }
    if (format && format !== 'All' && doc.input?.docFormat !== format) {
      return false;
    }
    if (q) {
      const haystack = [
        doc.input?.softwareName,
        doc.input?.technicalDetails,
        ...(doc.input?.keyFeatures || []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export async function getDocumentById(id) {
  const documents = await readDb();
  return documents.find((d) => d.id === id) || null;
}

export function deleteDocument(id) {
  return serialized(async () => {
    const documents = await readDb();
    const filtered = documents.filter((d) => d.id !== id);
    if (filtered.length === documents.length) return false;
    await writeDb(filtered);
    await deleteDocumentFromGoogleSheet(id);
    return true;
  });
}

export async function getExcelDatabaseBuffer() {
  await ensureExcelDb();
  return fs.readFile(config.paths.excelDbFile);
}

export async function getExcelDatabaseInfo() {
  const docs = await readDb();
  const stat = await fs.stat(config.paths.excelDbFile);
  return {
    engine: 'Excel (.xlsx)',
    path: path.relative(config.paths.root, config.paths.excelDbFile),
    recordCount: docs.length,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    googleSheet: getGoogleSheetStatus(),
  };
}
