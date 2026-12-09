import { Router } from 'express';
import { safeSlug } from '../middleware/sanitize.js';
import { buildHtmlExport, buildMarkdownDocument, buildPdfBuffer } from '../services/exporter.js';
import {
  getAppsScriptTemplate,
  syncAllDocumentsToGoogleSheet,
  testGoogleSheetConnection,
} from '../services/googleSheets.js';
import {
  deleteDocument,
  getDocumentById,
  getExcelDatabaseBuffer,
  getExcelDatabaseInfo,
  listDocuments,
} from '../services/storage.js';

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const { search = '', audience = 'All', format = 'All' } = req.query;
    const documents = await listDocuments({
      search: String(search),
      audience: String(audience),
      format: String(format),
    });
    return res.json({ documents });
  } catch (err) {
    return next(err);
  }
});

router.get('/database/info', async (_req, res, next) => {
  try {
    const info = await getExcelDatabaseInfo();
    return res.json({ database: info });
  } catch (err) {
    return next(err);
  }
});

router.get('/database/excel', async (_req, res, next) => {
  try {
    const buf = await getExcelDatabaseBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="docforge_database.xlsx"');
    return res.send(buf);
  } catch (err) {
    return next(err);
  }
});

router.get('/database/apps-script', async (_req, res, next) => {
  try {
    const script = await getAppsScriptTemplate();
    return res.json({ script });
  } catch (err) {
    return next(err);
  }
});

router.post('/database/google-sheet/test', async (req, res, next) => {
  try {
    const { webhookUrl, secret } = req.body || {};
    const override = webhookUrl ? { webhookUrl, secret } : null;
    const result = await testGoogleSheetConnection(override);
    return res.json({ status: result });
  } catch (err) {
    if (
      err.message.includes('not configured') ||
      err.message.includes('Unauthorized') ||
      err.message.includes('Sign-In') ||
      err.message.includes('non-JSON')
    ) {
      return res.status(400).json({ error: err.message });
    }
    return next(err);
  }
});

router.post('/database/google-sheet/sync', async (_req, res, next) => {
  try {
    const documents = await listDocuments();
    const result = await syncAllDocumentsToGoogleSheet(documents);
    return res.json({
      syncedCount: documents.length,
      spreadsheetName: result.spreadsheetName || 'Connected Google Sheet',
      spreadsheetUrl: result.spreadsheetUrl || '',
    });
  } catch (err) {
    if (
      err.message.includes('not configured') ||
      err.message.includes('Unauthorized') ||
      err.message.includes('Sign-In') ||
      err.message.includes('non-JSON')
    ) {
      return res.status(400).json({ error: err.message });
    }
    return next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const doc = await getDocumentById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found.' });
    return res.json({ document: doc });
  } catch (err) {
    return next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const deleted = await deleteDocument(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Document not found.' });
    return res.json({ deleted: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/export', async (req, res, next) => {
  try {
    const doc = await getDocumentById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found.' });

    const format = String(req.query.format || 'md').toLowerCase();
    const slug = safeSlug(doc.input?.softwareName);

    if (format === 'html') {
      const html = buildHtmlExport(doc);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.html"`);
      return res.send(html);
    }

    if (format === 'pdf') {
      const pdfBuffer = await buildPdfBuffer(doc);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.pdf"`);
      return res.send(pdfBuffer);
    }

    const md = buildMarkdownDocument(doc);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}.md"`);
    return res.send(md);
  } catch (err) {
    return next(err);
  }
});

export default router;
