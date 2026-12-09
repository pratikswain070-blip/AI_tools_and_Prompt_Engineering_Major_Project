/**
 * DocForge AI — Google Sheets Web App Database Connector
 *
 * Setup:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Delete any existing code in Code.gs and paste this entire script.
 * 3. (Optional) Set SECRET_TOKEN below if you want token verification alongside the Web App URL.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL (ends with /exec) and set it in your project's .env:
 *      GOOGLE_SHEET_WEBHOOK_URL=https://script.google.com/macros/s/.../exec
 *      GOOGLE_SHEET_SECRET=your_optional_secret_here
 */

const SECRET_TOKEN = '';
const MAX_CELL_CHARS = 49000;

const DOC_HEADERS = [
  'ID',
  'CreatedAt',
  'UpdatedAt',
  'SoftwareName',
  'KeyFeatures',
  'TechnicalDetails',
  'TargetAudience',
  'DocFormat',
  'DetailLevel',
  'Tone',
  'Strategy',
  'AccuracyScore',
  'Model',
  'TotalDurationMs',
  'VerificationSummary',
  'TechnicalDoc',
  'UserGuideDoc',
  'FaqDoc',
  'AssembledDoc',
  'SourceOfTruthJSON',
  'VerificationJSON',
  'MetadataJSON',
];

const VERIFY_HEADERS = [
  'DocumentID',
  'Timestamp',
  'SoftwareName',
  'DocFormat',
  'TargetAudience',
  'DetailLevel',
  'Tone',
  'Strategy',
  'AccuracyScore',
  'Status',
  'VerifiedClaims',
  'UnclearClaims',
  'UnsupportedClaims',
  'MissingFeatures',
  'AuditSummary',
];

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function isAuthorized(token) {
  if (!SECRET_TOKEN) return true;
  return String(token || '') === SECRET_TOKEN;
}

function capCell(value) {
  const s = String(value == null ? '' : value);
  return s.length > MAX_CELL_CHARS
    ? s.slice(0, MAX_CELL_CHARS - 15) + '\n...[truncated]'
    : s;
}

function ensureSheetWithHeaders(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange
      .setFontWeight('bold')
      .setBackground('#26201C')
      .setFontColor('#F9F8F6')
      .setVerticalAlignment('middle');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function buildDocRow(doc) {
  const input = doc.input || {};
  const sections = doc.sections || {};
  const verification = doc.verification || {};
  const metadata = doc.metadata || {};
  const score = Number(verification.accuracyScore || 0);

  return [
    String(doc.id || ''),
    String(doc.createdAt || ''),
    String(doc.updatedAt || ''),
    capCell(input.softwareName || ''),
    capCell((input.keyFeatures || []).join('\n')),
    capCell(input.technicalDetails || ''),
    String(input.targetAudience || 'Both'),
    String(input.docFormat || 'README'),
    String(input.detailLevel || 'Intermediate'),
    String(input.tone || 'Formal'),
    String(input.strategy || 'C'),
    score,
    String(metadata.model || ''),
    Number(metadata.totalDurationMs || 0),
    capCell(verification.summary || ''),
    capCell(sections.technical || ''),
    capCell(sections.userGuide || ''),
    capCell(sections.faq || ''),
    capCell(sections.assembled || ''),
    capCell(JSON.stringify(doc.sourceOfTruth || {})),
    capCell(JSON.stringify(verification)),
    capCell(JSON.stringify(metadata)),
  ];
}

function buildVerifyRow(doc) {
  const input = doc.input || {};
  const verification = doc.verification || {};
  const score = Number(verification.accuracyScore || 0);
  const status =
    score >= 85 ? 'High Grounding' : score >= 65 ? 'Moderate Review' : 'Hallucination Risk';

  return [
    String(doc.id || ''),
    String(doc.createdAt || ''),
    capCell(input.softwareName || ''),
    String(input.docFormat || 'README'),
    String(input.targetAudience || 'Both'),
    String(input.detailLevel || 'Intermediate'),
    String(input.tone || 'Formal'),
    String(input.strategy || 'C'),
    score,
    status,
    (verification.supportedClaims || []).length,
    (verification.unclearClaims || []).length,
    (verification.unsupportedClaims || []).length,
    (verification.missingFeatures || []).length,
    capCell(verification.summary || ''),
  ];
}

function styleScoreCell(sheet, rowIndex, colIndex, score) {
  const cell = sheet.getRange(rowIndex, colIndex);
  if (score >= 85) {
    cell.setBackground('#DCF0E4').setFontColor('#134E2F').setFontWeight('bold');
  } else if (score >= 65) {
    cell.setBackground('#FFF0CC').setFontColor('#69460E').setFontWeight('bold');
  } else {
    cell.setBackground('#FADDDD').setFontColor('#7A1A1A').setFontWeight('bold');
  }
}

function findRowById(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === String(id)) {
      return i + 2;
    }
  }
  return -1;
}

function upsertDocument(ss, doc) {
  const docsSheet = ensureSheetWithHeaders(ss, 'Documents', DOC_HEADERS);
  const verifySheet = ensureSheetWithHeaders(ss, 'Verification_Logs', VERIFY_HEADERS);
  const docRow = buildDocRow(doc);
  const verifyRow = buildVerifyRow(doc);
  const score = Number((doc.verification || {}).accuracyScore || 0);

  const existingDocRow = findRowById(docsSheet, doc.id);
  if (existingDocRow > 1) {
    docsSheet.getRange(existingDocRow, 1, 1, DOC_HEADERS.length).setValues([docRow]);
    styleScoreCell(docsSheet, existingDocRow, 12, score);
  } else {
    docsSheet.insertRowAfter(1);
    docsSheet.getRange(2, 1, 1, DOC_HEADERS.length).setValues([docRow]);
    styleScoreCell(docsSheet, 2, 12, score);
  }

  const existingVerifyRow = findRowById(verifySheet, doc.id);
  if (existingVerifyRow > 1) {
    verifySheet.getRange(existingVerifyRow, 1, 1, VERIFY_HEADERS.length).setValues([verifyRow]);
    styleScoreCell(verifySheet, existingVerifyRow, 9, score);
  } else {
    verifySheet.insertRowAfter(1);
    verifySheet.getRange(2, 1, 1, VERIFY_HEADERS.length).setValues([verifyRow]);
    styleScoreCell(verifySheet, 2, 9, score);
  }
}

function deleteById(ss, id) {
  const docsSheet = ensureSheetWithHeaders(ss, 'Documents', DOC_HEADERS);
  const verifySheet = ensureSheetWithHeaders(ss, 'Verification_Logs', VERIFY_HEADERS);

  const docRow = findRowById(docsSheet, id);
  if (docRow > 1) docsSheet.deleteRow(docRow);

  const verifyRow = findRowById(verifySheet, id);
  if (verifyRow > 1) verifySheet.deleteRow(verifyRow);
}

function syncAllDocuments(ss, documents) {
  const docsSheet = ensureSheetWithHeaders(ss, 'Documents', DOC_HEADERS);
  const verifySheet = ensureSheetWithHeaders(ss, 'Verification_Logs', VERIFY_HEADERS);

  if (docsSheet.getLastRow() > 1) {
    docsSheet.deleteRows(2, docsSheet.getLastRow() - 1);
  }
  if (verifySheet.getLastRow() > 1) {
    verifySheet.deleteRows(2, verifySheet.getLastRow() - 1);
  }

  if (!Array.isArray(documents) || documents.length === 0) return;

  const docRows = documents.map(buildDocRow);
  const verifyRows = documents.map(buildVerifyRow);

  docsSheet.getRange(2, 1, docRows.length, DOC_HEADERS.length).setValues(docRows);
  verifySheet.getRange(2, 1, verifyRows.length, VERIFY_HEADERS.length).setValues(verifyRows);

  for (let i = 0; i < documents.length; i++) {
    const score = Number((documents[i].verification || {}).accuracyScore || 0);
    styleScoreCell(docsSheet, i + 2, 12, score);
    styleScoreCell(verifySheet, i + 2, 9, score);
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!isAuthorized(params.token)) {
      return jsonResponse({ ok: false, error: 'Unauthorized token' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const docsSheet = ensureSheetWithHeaders(ss, 'Documents', DOC_HEADERS);
    ensureSheetWithHeaders(ss, 'Verification_Logs', VERIFY_HEADERS);

    const action = params.action || 'ping';
    if (action === 'list') {
      const lastRow = docsSheet.getLastRow();
      const rows = lastRow > 1 ? docsSheet.getRange(2, 1, lastRow - 1, DOC_HEADERS.length).getValues() : [];
      return jsonResponse({ ok: true, count: rows.length, rows: rows });
    }

    return jsonResponse({
      ok: true,
      service: 'DocForge AI Google Sheet Connector',
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      documentCount: Math.max(0, docsSheet.getLastRow() - 1),
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!isAuthorized(body.token)) {
      return jsonResponse({ ok: false, error: 'Unauthorized token' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = body.action || '';

    if (action === 'upsert' && body.document) {
      upsertDocument(ss, body.document);
      return jsonResponse({ ok: true, action: 'upsert', id: body.document.id });
    }

    if (action === 'delete' && body.id) {
      deleteById(ss, body.id);
      return jsonResponse({ ok: true, action: 'delete', id: body.id });
    }

    if (action === 'syncAll') {
      const docs = Array.isArray(body.documents) ? body.documents : [];
      syncAllDocuments(ss, docs);
      return jsonResponse({
        ok: true,
        action: 'syncAll',
        syncedCount: docs.length,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
      });
    }

    return jsonResponse({ ok: false, error: 'Unsupported action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}
