import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanText, safeSlug, validateDocInput } from '../server/middleware/sanitize.js';
import { buildPrompt, loadPromptTemplate, renderPrompt } from '../server/services/promptLoader.js';
import { parseCsvRecords } from '../server/services/batch.js';
import { extractJsonFromText } from '../server/services/claudeClient.js';
import { buildPdfBuffer } from '../server/services/exporter.js';

test('buildPdfBuffer produces structured PDF with tables, code blocks, and verification scorecard', async () => {
  const buf = await buildPdfBuffer({
    input: {
      softwareName: 'PulseQueue',
      docFormat: 'README',
      targetAudience: 'Both',
      detailLevel: 'Intermediate',
      tone: 'Formal',
      strategy: 'C',
    },
    metadata: { model: 'groq/openai/gpt-oss-120b' },
    verification: {
      accuracyScore: 96,
      summary: 'All core features verified against Source of Truth.',
      supportedClaims: [{ claim: 'Redis Streams broker' }],
      unclearClaims: [],
      unsupportedClaims: [],
      missingFeatures: [],
    },
    sections: {
      assembled: [
        '# PulseQueue',
        '',
        '> Grounded specification overview',
        '',
        '## Endpoints',
        '| Method | Path | Description |',
        '| :--- | :--- | :--- |',
        '| `POST` | `/api/v1/jobs` | Enqueue job |',
        '',
        '```bash',
        'REDIS_URL=redis://localhost:6379',
        '```',
      ].join('\n'),
    },
  });
  assert.equal(buf.subarray(0, 4).toString(), '%PDF');
  assert.ok(buf.length > 2000);
});

test('extractJsonFromText repairs unescaped control characters inside string literals', () => {
  const messy = 'Here is the JSON:\n```json\n{\n  "winner": "C",\n  "summary": "Line 1\nLine 2\twith tab",\n  "scores": { "A": { "clarity": 70, }, },\n}\n```';
  const parsed = extractJsonFromText(messy);
  assert.equal(parsed.winner, 'C');
  assert.equal(parsed.summary, 'Line 1\nLine 2\twith tab');
  assert.equal(parsed.scores.A.clarity, 70);
});

test('cleanText strips dangerous control characters while preserving newlines', () => {
  const dirty = 'Hello\u0000\u0007World\nLine2';
  assert.equal(cleanText(dirty), 'HelloWorld\nLine2');
});

test('safeSlug generates filesystem-safe lowercase slugs', () => {
  assert.equal(safeSlug('PulseQueue v2.0! / API'), 'pulsequeue-v2-0-api');
  assert.equal(safeSlug('   '), 'document');
});

test('validateDocInput rejects missing required fields and normalizes valid inputs', () => {
  const bad = validateDocInput({ softwareName: 'A', keyFeatures: [], technicalDetails: 'short' });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 3);

  const good = validateDocInput({
    softwareName: 'PulseQueue',
    keyFeatures: 'Job scheduling\nDead letter queue',
    technicalDetails: 'Go 1.22 with Redis 7 Streams and PostgreSQL 16 storage.',
    targetAudience: 'InvalidAudience',
    docFormat: 'README',
    detailLevel: 'Expert',
    tone: 'Concise',
    strategy: 'C',
  });
  assert.equal(good.valid, true);
  assert.deepEqual(good.data.keyFeatures, ['Job scheduling', 'Dead letter queue']);
  assert.equal(good.data.targetAudience, 'Both');
});

test('promptLoader strips engineering comments and interpolates placeholders', async () => {
  const tpl = await loadPromptTemplate('step1-analysis.txt');
  assert.ok(!tpl.includes('//#'));
  const rendered = renderPrompt('Hello {{softwareName}} ({{tone}})', {
    softwareName: 'VaultLite',
    tone: 'Concise',
  });
  assert.equal(rendered, 'Hello VaultLite (Concise)');

  const full = await buildPrompt('strategy-a-zeroshot.txt', {
    softwareName: 'DemoApp',
    targetAudience: 'Developers',
    docFormat: 'README',
    detailLevel: 'Intermediate',
    tone: 'Formal',
    keyFeatures: '1. Fast indexing',
    technicalDetails: 'Node.js and SQLite',
  });
  assert.ok(full.includes('DemoApp'));
  assert.ok(!full.includes('{{softwareName}}'));
});

test('parseCsvRecords parses quoted CSV cells accurately', () => {
  const csv = [
    'softwareName,keyFeatures,technicalDetails',
    '"PulseQueue","Retries; Metrics","Built with Go 1.22 and Redis 7"',
  ].join('\n');
  const rows = parseCsvRecords(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].softwareName, 'PulseQueue');
  assert.equal(rows[0].keyFeatures, 'Retries; Metrics');
});
