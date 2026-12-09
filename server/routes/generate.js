import { Router } from 'express';
import multer from 'multer';
import { SAMPLE_SOFTWARE_CASES } from '../data/samples.js';
import { validateDocInput } from '../middleware/sanitize.js';
import { regenerateSection, runDocumentationPipeline } from '../services/pipeline.js';
import { analyzeCodeZip } from '../services/zipAnalyzer.js';

const router = Router();
const zipUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.get('/samples', (_req, res) => {
  res.json({ samples: SAMPLE_SOFTWARE_CASES });
});

/**
 * POST /api/analyze-zip
 * Optional helper endpoint: extracts softwareName, keyFeatures, and technicalDetails from an uploaded .zip archive.
 */
router.post('/analyze-zip', zipUpload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a .zip archive of your codebase.' });
    }
    const name = req.file.originalname || 'codebase.zip';
    if (!name.toLowerCase().endsWith('.zip')) {
      return res.status(400).json({ error: 'Only .zip archives are supported.' });
    }
    const extracted = await analyzeCodeZip(req.file.buffer, name);
    return res.json({ extracted });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/generate
 * Runs the 6-step prompt-chaining workflow.
 * Supports live Server-Sent Events (SSE) when ?stream=true or Accept includes text/event-stream.
 */
router.post('/generate', async (req, res, next) => {
  const check = validateDocInput(req.body);
  if (!check.valid) {
    return res.status(400).json({ error: check.errors.join(' '), errors: check.errors });
  }

  const wantsStream =
    req.query.stream === 'true' ||
    (req.headers.accept || '').includes('text/event-stream');

  if (!wantsStream) {
    try {
      const doc = await runDocumentationPipeline(check.data, { persist: true });
      return res.status(201).json({ document: doc });
    } catch (err) {
      return next(err);
    }
  }

  // SSE streaming mode for real-time stepper updates
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const doc = await runDocumentationPipeline(check.data, {
      persist: true,
      onStep: (stepInfo) => sendEvent('step', stepInfo),
    });
    sendEvent('complete', { document: doc });
    return res.end();
  } catch (err) {
    sendEvent('error', { message: err.message || 'Pipeline execution failed.' });
    return res.end();
  }
});

/**
 * POST /api/regenerate-section
 * Regenerates a single section (technical | userGuide | faq | assembled) and re-verifies.
 */
router.post('/regenerate-section', async (req, res, next) => {
  try {
    const { documentId, sectionKey, existingDoc } = req.body || {};
    if (!sectionKey) {
      return res.status(400).json({ error: 'sectionKey is required.' });
    }
    const updated = await regenerateSection({ documentId, sectionKey, existingDoc });
    return res.json({ document: updated });
  } catch (err) {
    return next(err);
  }
});

export default router;
