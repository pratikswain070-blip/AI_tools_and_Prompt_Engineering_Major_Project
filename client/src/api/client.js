const API_BASE = '/api';

async function parseError(res) {
  try {
    const data = await res.json();
    return data.error || `Request failed with status ${res.status}`;
  } catch {
    return `Request failed with status ${res.status}`;
  }
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchSamples() {
  const res = await fetch(`${API_BASE}/samples`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

/**
 * Stream the 6-step pipeline via SSE over fetch POST.
 */
export async function generateWithStream(payload, onStep) {
  const res = await fetch(`${API_BASE}/generate?stream=true`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(await parseError(res));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalDoc = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let eventType = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) eventType = line.slice(6).trim();
        if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      const parsed = JSON.parse(dataStr);

      if (eventType === 'step' && typeof onStep === 'function') {
        onStep(parsed);
      } else if (eventType === 'complete') {
        finalDoc = parsed.document;
      } else if (eventType === 'error') {
        throw new Error(parsed.message || 'Pipeline error');
      }
    }
  }

  if (!finalDoc) {
    throw new Error('Generation stream ended without returning a document.');
  }
  return finalDoc;
}

export async function regenerateDocSection({ documentId, sectionKey, existingDoc }) {
  const res = await fetch(`${API_BASE}/regenerate-section`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentId, sectionKey, existingDoc }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function listHistory({ search = '', audience = 'All', format = 'All' } = {}) {
  const params = new URLSearchParams({ search, audience, format });
  const res = await fetch(`${API_BASE}/documents?${params.toString()}`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteHistoryDocument(id) {
  const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function getExportUrl(id, format) {
  return `${API_BASE}/documents/${encodeURIComponent(id)}/export?format=${encodeURIComponent(format)}`;
}

export async function fetchDatabaseInfo() {
  const res = await fetch(`${API_BASE}/documents/database/info`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function getExcelDbDownloadUrl() {
  return `${API_BASE}/documents/database/excel`;
}

export function getSampleBatchExcelUrl() {
  return `${API_BASE}/batch/sample-excel`;
}

export async function fetchAppsScriptTemplate() {
  const res = await fetch(`${API_BASE}/documents/database/apps-script`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function testGoogleSheetConnection(payload = {}) {
  const res = await fetch(`${API_BASE}/documents/database/google-sheet/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function syncAllToGoogleSheet() {
  const res = await fetch(`${API_BASE}/documents/database/google-sheet/sync`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function uploadBatchFile(file, onProgress) {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE}/batch?stream=true`, {
    method: 'POST',
    headers: { Accept: 'text/event-stream' },
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalBatch = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let eventType = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) eventType = line.slice(6).trim();
        if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      const parsed = JSON.parse(dataStr);

      if (eventType === 'progress' && typeof onProgress === 'function') {
        onProgress(parsed);
      } else if (eventType === 'complete') {
        finalBatch = parsed.batch;
      } else if (eventType === 'error') {
        throw new Error(parsed.message || 'Batch processing failed.');
      }
    }
  }

  if (!finalBatch) {
    throw new Error('Batch stream ended without returning summary.');
  }
  return { batch: finalBatch };
}

export async function analyzeCodeZipUpload(file) {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE}/analyze-zip`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}
