import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

const REQUEST_TIMEOUT_MS = 15000;

export function isGoogleSheetConfigured() {
  return Boolean(config.googleSheetWebhookUrl || process.env.GOOGLE_SHEET_WEBHOOK_URL);
}

function resolveCredentials(overrideConfig = null) {
  const webhookUrl = String(
    overrideConfig?.webhookUrl ||
      config.googleSheetWebhookUrl ||
      process.env.GOOGLE_SHEET_WEBHOOK_URL ||
      ''
  ).trim();
  const secret = String(
    overrideConfig?.secret || config.googleSheetSecret || process.env.GOOGLE_SHEET_SECRET || ''
  ).trim();
  return { webhookUrl, secret };
}

async function parseAppsScriptResponse(res) {
  const text = await res.text();
  if (res.url && res.url.includes('accounts.google.com')) {
    throw new Error(
      'Google Apps Script redirected to Sign-In. In Apps Script, open Deploy -> Manage deployments -> Edit, set "Who has access" to "Anyone", and redeploy.'
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      `Google Sheet Web App returned non-JSON response (HTTP ${res.status}). Make sure Code.gs uses the DocForge script and is deployed with access "Anyone".`
    );
  }

  if (!res.ok || parsed?.ok === false) {
    throw new Error(parsed?.error || `Google Sheet Web App failed (HTTP ${res.status}).`);
  }
  return parsed;
}

async function sendSheetGet(params = {}, overrideConfig = null) {
  const { webhookUrl, secret } = resolveCredentials(overrideConfig);

  if (!webhookUrl) {
    throw new Error('GOOGLE_SHEET_WEBHOOK_URL is not configured in .env.');
  }

  const url = new URL(webhookUrl);
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null) url.searchParams.set(key, String(val));
  });
  if (secret) {
    url.searchParams.set('token', secret);
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return parseAppsScriptResponse(res);
}

async function sendSheetPost(payload, overrideConfig = null) {
  const { webhookUrl, secret } = resolveCredentials(overrideConfig);

  if (!webhookUrl) {
    throw new Error('GOOGLE_SHEET_WEBHOOK_URL is not configured in .env.');
  }

  const body = {
    ...payload,
    ...(secret ? { token: secret } : {}),
  };

  // Apps Script Web Apps expect text/plain or application/json and respond via 302 redirect
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    redirect: 'follow',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return parseAppsScriptResponse(res);
}

export function getGoogleSheetStatus() {
  const { secret } = resolveCredentials();
  return {
    configured: isGoogleSheetConfigured(),
    mode: isGoogleSheetConfigured() ? 'Google Apps Script Web App' : 'Not configured',
    hasSecret: Boolean(secret),
  };
}

export async function testGoogleSheetConnection(overrideConfig = null) {
  const ping = await sendSheetGet({ action: 'ping' }, overrideConfig);
  return {
    connected: true,
    spreadsheetName: ping.spreadsheetName || 'Connected Google Sheet',
    spreadsheetUrl: ping.spreadsheetUrl || '',
    documentCount: Number(ping.documentCount ?? 0),
  };
}

export async function syncDocumentToGoogleSheet(document) {
  if (!isGoogleSheetConfigured()) return { skipped: true };
  try {
    return await sendSheetPost({ action: 'upsert', document });
  } catch (err) {
    console.warn('[DocForge] Google Sheet upsert sync failed:', err.message);
    return { synced: false, error: err.message };
  }
}

export async function deleteDocumentFromGoogleSheet(id) {
  if (!isGoogleSheetConfigured()) return { skipped: true };
  try {
    return await sendSheetPost({ action: 'delete', id });
  } catch (err) {
    console.warn('[DocForge] Google Sheet delete sync failed:', err.message);
    return { synced: false, error: err.message };
  }
}

export async function syncAllDocumentsToGoogleSheet(documents) {
  return sendSheetPost({ action: 'syncAll', documents });
}

export async function getAppsScriptTemplate() {
  const scriptPath = path.join(config.paths.root, 'scripts', 'google_apps_script.gs');
  return fs.readFile(scriptPath, 'utf8');
}
