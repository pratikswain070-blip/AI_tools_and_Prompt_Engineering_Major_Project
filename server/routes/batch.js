import { Router } from 'express';
import multer from 'multer';
import {
  buildSampleExcelBatchBuffer,
  parseBatchPayload,
  parseExcelBatchBuffer,
  processBatchItems,
} from '../services/batch.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.get('/sample-excel', async (_req, res, next) => {
  try {
    const buf = await buildSampleExcelBatchBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="docforge-sample-batch.xlsx"');
    return res.send(Buffer.from(buf));
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/batch
 * Accepts multipart upload (.json, .csv, or .xlsx) or JSON { content, filename }.
 * Supports SSE progress streaming when ?stream=true or Accept includes text/event-stream.
 */
router.post('/', upload.single('file'), async (req, res, next) => {
  try {
    let items;

    if (req.file) {
      const filename = (req.file.originalname || 'batch.json').toLowerCase();
      if (filename.endsWith('.xlsx')) {
        items = await parseExcelBatchBuffer(req.file.buffer);
      } else {
        const rawText = req.file.buffer.toString('utf8');
        items = parseBatchPayload(rawText, filename);
      }
    } else if (typeof req.body?.content === 'string') {
      items = parseBatchPayload(req.body.content, req.body.filename || 'batch.json');
    } else if (Array.isArray(req.body?.items)) {
      items = req.body.items;
    } else {
      return res.status(400).json({ error: 'Upload a JSON, CSV, or Excel (.xlsx) file to process in batch mode.' });
    }

    const wantsStream =
      req.query.stream === 'true' ||
      (req.headers.accept || '').includes('text/event-stream');

    if (!wantsStream) {
      const summary = await processBatchItems(items);
      return res.status(201).json({ batch: summary });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event, data) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const summary = await processBatchItems(items, {
        onProgress: (prog) => sendEvent('progress', prog),
      });
      sendEvent('complete', { batch: summary });
      return res.end();
    } catch (err) {
      sendEvent('error', { message: err.message || 'Batch processing failed.' });
      return res.end();
    }
  } catch (err) {
    return next(err);
  }
});

export default router;
