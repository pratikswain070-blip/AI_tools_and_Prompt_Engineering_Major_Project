import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';

// Force deterministic Demo Mode for automated pipeline verification without live API calls
process.env.DOCFORGE_DEMO_MODE = 'true';
process.env.NODE_ENV = 'test';

const { createApp } = await import('../server/index.js');
const { config, resolveProvider, resolveVerifierProvider } = await import('../server/config.js');
// Keep live Google Sheet untouched during deterministic offline tests
config.googleSheetWebhookUrl = '';
config.googleSheetSecret = '';
process.env.GOOGLE_SHEET_WEBHOOK_URL = '';
process.env.GOOGLE_SHEET_SECRET = '';
const { callClaude } = await import('../server/services/claudeClient.js');
const { runDocumentationPipeline, regenerateSection } = await import(
  '../server/services/pipeline.js'
);
const { comparePromptStrategies } = await import('../server/services/comparison.js');
const { SAMPLE_SOFTWARE_CASES } = await import('../server/data/samples.js');
const { validateDocInput } = await import('../server/middleware/sanitize.js');
const { analyzeCodeZip } = await import('../server/services/zipAnalyzer.js');
const { default: JSZip } = await import('../server/node_modules/jszip/lib/index.js');

test('6-step prompt-chaining pipeline executes all steps in order and returns verification score', async () => {
  const sample = validateDocInput(SAMPLE_SOFTWARE_CASES[0]).data;
  const events = [];

  const doc = await runDocumentationPipeline(sample, {
    persist: false,
    onStep: (evt) => events.push(evt),
  });

  assert.equal(events.filter((e) => e.status === 'done').length, 6);
  assert.ok(doc.sourceOfTruth.softwareName === 'PulseQueue');
  assert.ok(doc.sections.technical.includes('PulseQueue'));
  assert.ok(doc.sections.userGuide.length > 50);
  assert.ok(doc.sections.faq.includes('Q1.'));
  assert.ok(doc.sections.assembled.includes('Table of Contents'));
  assert.ok(doc.verification.accuracyScore >= 80 && doc.verification.accuracyScore <= 100);
});

test('pipeline adapts output structure and prompts to all 5 generation factors', async () => {
  const apiInput = validateDocInput({
    ...SAMPLE_SOFTWARE_CASES[1],
    targetAudience: 'Developers',
    docFormat: 'API Reference',
    detailLevel: 'Expert',
    tone: 'Concise',
    strategy: 'C',
  }).data;
  const userInput = validateDocInput({
    ...SAMPLE_SOFTWARE_CASES[2],
    targetAudience: 'End Users',
    docFormat: 'User Guide',
    detailLevel: 'Beginner',
    tone: 'Friendly',
    strategy: 'A',
  }).data;

  const [apiDoc, userDoc] = await Promise.all([
    runDocumentationPipeline(apiInput, { persist: false }),
    runDocumentationPipeline(userInput, { persist: false }),
  ]);

  assert.ok(apiDoc.sections.assembled.includes('API Specification & Reference'));
  assert.ok(apiDoc.sections.assembled.includes('Developer Integration Quickstart'));
  assert.ok(apiDoc.promptsUsed.step2.includes('write exclusively for software engineers'.replace('w', 'W')));
  assert.ok(apiDoc.promptsUsed.step2.includes('Expert depth'));
  assert.ok(apiDoc.promptsUsed.step2.includes('Concise tone'));
  assert.ok(apiDoc.promptsUsed.step2.includes('Prompt C (Structured + Few-Shot + CoT Checklist)'));

  assert.ok(userDoc.sections.assembled.includes('Step-by-Step User Guide'));
  assert.ok(userDoc.sections.assembled.includes('System Requirements & Setup Notes'));
  assert.ok(userDoc.promptsUsed.step3.includes('non-technical ordinary users'));
  assert.ok(userDoc.promptsUsed.step3.includes('Beginner depth'));
  assert.ok(userDoc.promptsUsed.step3.includes('Friendly tone'));
  assert.ok(userDoc.promptsUsed.step3.includes('Prompt A (Basic Zero-Shot)'));
});

test('regenerateSection updates target section and preserves verification report', async () => {
  const sample = validateDocInput(SAMPLE_SOFTWARE_CASES[1]).data;
  const doc = await runDocumentationPipeline(sample, { persist: false });
  const updated = await regenerateSection({ existingDoc: doc, sectionKey: 'faq' });
  assert.ok(updated.sections.faq.includes('Q1.'));
  assert.ok(typeof updated.verification.accuracyScore === 'number');
});

test('comparePromptStrategies runs Strategy A, B, C and scores all metrics', async () => {
  const sample = validateDocInput(SAMPLE_SOFTWARE_CASES[2]).data;
  const cmp = await comparePromptStrategies(sample);

  assert.ok(cmp.strategies.A.output.length > 20);
  assert.ok(cmp.strategies.B.output.length > 20);
  assert.ok(cmp.strategies.C.output.length > 20);
  assert.ok(['A', 'B', 'C'].includes(cmp.winner));
  assert.ok(typeof cmp.strategies.C.verificationScore === 'number');
});

test('Express HTTP API supports health, generate, history, export (md/html/pdf), batch, and test-suite', async () => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  let createdId = null;
  let batchDirToClean = null;

  try {
    // Health
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.demoMode, true);

    // Validation failure
    const badRes = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ softwareName: 'X' }),
    });
    assert.equal(badRes.status, 400);

    // Generate & persist
    const genRes = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(SAMPLE_SOFTWARE_CASES[0]),
    });
    assert.equal(genRes.status, 201);
    const { document } = await genRes.json();
    createdId = document.id;
    assert.ok(createdId);

    // History filter
    const histRes = await fetch(`${baseUrl}/api/documents?search=PulseQueue`);
    assert.equal(histRes.status, 200);
    const hist = await histRes.json();
    assert.ok(hist.documents.some((d) => d.id === createdId));

    // Exports (md, html, pdf)
    const mdRes = await fetch(`${baseUrl}/api/documents/${createdId}/export?format=md`);
    assert.equal(mdRes.status, 200);
    assert.ok((await mdRes.text()).includes('PulseQueue'));

    const htmlRes = await fetch(`${baseUrl}/api/documents/${createdId}/export?format=html`);
    assert.equal(htmlRes.status, 200);
    assert.ok((await htmlRes.text()).includes('<!DOCTYPE html>'));

    const pdfRes = await fetch(`${baseUrl}/api/documents/${createdId}/export?format=pdf`);
    assert.equal(pdfRes.status, 200);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 4).toString(), '%PDF');

    // Batch mode
    const batchRes = await fetch(`${baseUrl}/api/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [SAMPLE_SOFTWARE_CASES[4]] }),
    });
    assert.equal(batchRes.status, 201);
    const { batch } = await batchRes.json();
    assert.equal(batch.succeeded, 1);
    batchDirToClean = path.join(config.paths.root, batch.outputDirectory);
    for (const r of batch.results) {
      if (r.id) {
        await fetch(`${baseUrl}/api/documents/${r.id}`, { method: 'DELETE' });
      }
    }

    // Excel Database endpoints
    const dbInfoRes = await fetch(`${baseUrl}/api/documents/database/info`);
    assert.equal(dbInfoRes.status, 200);
    const dbInfo = await dbInfoRes.json();
    assert.equal(dbInfo.database.engine, 'Excel (.xlsx)');

    const dbExcelRes = await fetch(`${baseUrl}/api/documents/database/excel`);
    assert.equal(dbExcelRes.status, 200);
    const xlsxBuf = Buffer.from(await dbExcelRes.arrayBuffer());
    assert.equal(xlsxBuf.subarray(0, 2).toString(), 'PK');

    // Sample Excel batch template + .xlsx batch upload
    const sampleXlsxRes = await fetch(`${baseUrl}/api/batch/sample-excel`);
    assert.equal(sampleXlsxRes.status, 200);
    const sampleXlsxBuf = Buffer.from(await sampleXlsxRes.arrayBuffer());
    assert.equal(sampleXlsxBuf.subarray(0, 2).toString(), 'PK');

    const xlsxForm = new FormData();
    xlsxForm.append(
      'file',
      new Blob([sampleXlsxBuf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'sample-batch.xlsx'
    );
    const xlsxBatchRes = await fetch(`${baseUrl}/api/batch`, { method: 'POST', body: xlsxForm });
    assert.equal(xlsxBatchRes.status, 201);
    const { batch: xlsxBatch } = await xlsxBatchRes.json();
    assert.equal(xlsxBatch.succeeded, 2);
    const xlsxBatchDir = path.join(config.paths.root, xlsxBatch.outputDirectory);
    for (const r of xlsxBatch.results) {
      if (r.id) {
        await fetch(`${baseUrl}/api/documents/${r.id}`, { method: 'DELETE' });
      }
    }
    await fs.rm(xlsxBatchDir, { recursive: true, force: true });

    // Delete created document
    const delRes = await fetch(`${baseUrl}/api/documents/${createdId}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    createdId = null;

    // Samples endpoint
    const sampRes = await fetch(`${baseUrl}/api/samples`);
    assert.equal(sampRes.status, 200);
    const sampData = await sampRes.json();
    assert.equal(sampData.samples.length, 5);

    // Optional ZIP upload endpoint
    const zip = new JSZip();
    zip.file(
      'package.json',
      JSON.stringify({ name: 'zip-demo-api', dependencies: { express: '^4.21.0' } })
    );
    zip.file(
      'src/server.js',
      "import express from 'express';\nconst app = express();\napp.get('/api/ping', (req, res) => res.json({ ok: true }));\nconst key = process.env.SERVICE_KEY;"
    );
    zip.file('node_modules/ignored/index.js', 'console.log("should be skipped");');
    const zipBuf = await zip.generateAsync({ type: 'nodebuffer' });

    const directExtracted = await analyzeCodeZip(zipBuf, 'zip-demo-api.zip');
    assert.equal(directExtracted.softwareName, 'zip-demo-api');
    assert.equal(directExtracted.filesAnalyzed, 2);
    assert.ok(directExtracted.technicalDetails.includes('express'));

    const form = new FormData();
    form.append('file', new Blob([zipBuf], { type: 'application/zip' }), 'zip-demo-api.zip');
    const zipRes = await fetch(`${baseUrl}/api/analyze-zip`, { method: 'POST', body: form });
    assert.equal(zipRes.status, 200);
    const zipJson = await zipRes.json();
    assert.equal(zipJson.extracted.softwareName, 'zip-demo-api');
  } finally {
    server.close();
    if (createdId) {
      await fs.rm(config.paths.dbFile, { force: true });
    }
    if (batchDirToClean) {
      await fs.rm(batchDirToClean, { recursive: true, force: true });
    }
  }
});

test('multi-provider resolver supports Groq as primary, fallback, and independent verifier', async () => {
  const prevGroq = config.groqApiKey;
  const prevGemini = config.geminiApiKey;
  const prevLlm = config.llmProvider;
  const prevVerify = config.verifyProvider;
  try {
    config.groqApiKey = 'test-groq-key';
    config.geminiApiKey = 'test-gemini-key';
    config.verifyProvider = 'auto';

    config.llmProvider = 'auto';
    assert.equal(resolveProvider(), 'groq');
    assert.equal(resolveVerifierProvider(), 'gemini');

    config.llmProvider = 'gemini';
    assert.equal(resolveProvider(), 'gemini');
    assert.equal(resolveVerifierProvider(), 'groq');

    const res = await callClaude({
      prompt: 'test',
      preferredProvider: 'groq',
      stepHint: 'step1',
      contextPayload: { input: { softwareName: 'GroqTest', keyFeatures: ['Fast inference'], technicalDetails: 'Node.js' } },
    });
    assert.ok(res.model.startsWith('groq/'));
  } finally {
    config.groqApiKey = prevGroq;
    config.geminiApiKey = prevGemini;
    config.llmProvider = prevLlm;
    config.verifyProvider = prevVerify;
  }
});

test('Google Apps Script Web App connector endpoints support template fetch, test ping, and full sync', async () => {
  const receivedActions = [];
  const mockWebhookServer = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET') {
      if (reqUrl.searchParams.get('token') !== 'gs-secret-123') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Unauthorized token' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          spreadsheetName: 'Mock DocForge Sheet',
          spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/mock/edit',
          documentCount: 1,
        })
      );
      return;
    }

    let rawBody = '';
    req.on('data', (chunk) => {
      rawBody += chunk;
    });
    req.on('end', () => {
      const payload = JSON.parse(rawBody || '{}');
      if (payload.token !== 'gs-secret-123') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Unauthorized token' }));
        return;
      }
      receivedActions.push(payload.action);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          action: payload.action,
          syncedCount: Array.isArray(payload.documents) ? payload.documents.length : undefined,
          spreadsheetName: 'Mock DocForge Sheet',
          spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/mock/edit',
        })
      );
    });
  });

  await new Promise((resolve) => mockWebhookServer.listen(0, '127.0.0.1', resolve));
  const mockAddress = mockWebhookServer.address();
  const mockWebhookUrl = `http://127.0.0.1:${mockAddress.port}/exec`;

  const app = createApp();
  const appServer = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${appServer.address().port}`;

  const prevWebhook = config.googleSheetWebhookUrl;
  const prevSecret = config.googleSheetSecret;

  try {
    // 1. Fetch ready-to-paste Apps Script template
    const scriptRes = await fetch(`${baseUrl}/api/documents/database/apps-script`);
    assert.equal(scriptRes.status, 200);
    const scriptData = await scriptRes.json();
    assert.ok(scriptData.script.includes('function doGet(e)'));
    assert.ok(scriptData.script.includes('function doPost(e)'));

    // 2. Test connection with inline override URL + wrong secret rejection
    const badTestRes = await fetch(`${baseUrl}/api/documents/database/google-sheet/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookUrl: mockWebhookUrl, secret: 'wrong' }),
    });
    assert.equal(badTestRes.status, 400);

    const goodTestRes = await fetch(`${baseUrl}/api/documents/database/google-sheet/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookUrl: mockWebhookUrl, secret: 'gs-secret-123' }),
    });
    assert.equal(goodTestRes.status, 200);
    const goodTestJson = await goodTestRes.json();
    assert.equal(goodTestJson.status.spreadsheetName, 'Mock DocForge Sheet');

    // 3. Configure webhook on runtime config & test full sync + upsert + delete hooks
    config.googleSheetWebhookUrl = mockWebhookUrl;
    config.googleSheetSecret = 'gs-secret-123';

    const genRes = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(SAMPLE_SOFTWARE_CASES[0]),
    });
    assert.equal(genRes.status, 201);
    const { document } = await genRes.json();

    const syncRes = await fetch(`${baseUrl}/api/documents/database/google-sheet/sync`, {
      method: 'POST',
    });
    assert.equal(syncRes.status, 200);
    const syncJson = await syncRes.json();
    assert.equal(syncJson.spreadsheetName, 'Mock DocForge Sheet');

    const delRes = await fetch(`${baseUrl}/api/documents/${document.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);

    assert.ok(receivedActions.includes('upsert'));
    assert.ok(receivedActions.includes('syncAll'));
    assert.ok(receivedActions.includes('delete'));
  } finally {
    config.googleSheetWebhookUrl = prevWebhook;
    config.googleSheetSecret = prevSecret;
    appServer.close();
    mockWebhookServer.close();
  }
});
