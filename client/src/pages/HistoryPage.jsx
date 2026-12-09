import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  FolderOutput,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  deleteHistoryDocument,
  fetchAppsScriptTemplate,
  fetchDatabaseInfo,
  getExcelDbDownloadUrl,
  getExportUrl,
  getSampleBatchExcelUrl,
  listHistory,
  syncAllToGoogleSheet,
  testGoogleSheetConnection,
  uploadBatchFile,
} from '../api/client.js';
import SkeletonLoader from '../components/SkeletonLoader.jsx';
import { FALLBACK_SAMPLES } from '../data/samples.js';
import { useToast } from '../hooks/useToast.jsx';

export default function HistoryPage({ onReopenDocument }) {
  const { addToast } = useToast();
  const [docs, setDocs] = useState([]);
  const [dbInfo, setDbInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [audience, setAudience] = useState('All');
  const [format, setFormat] = useState('All');

  const [batchFile, setBatchFile] = useState(null);
  const [runningBatch, setRunningBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState(null);
  const [batchResult, setBatchResult] = useState(null);

  const [showSheetSetup, setShowSheetSetup] = useState(false);
  const [appsScriptCode, setAppsScriptCode] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [testWebhookUrl, setTestWebhookUrl] = useState('');
  const [testSecret, setTestSecret] = useState('');
  const [testingSheet, setTestingSheet] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [sheetStatusInfo, setSheetStatusInfo] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, infoRes] = await Promise.all([
        listHistory({ search, audience, format }),
        fetchDatabaseInfo().catch(() => null),
      ]);
      setDocs(res.documents || []);
      if (infoRes?.database) setDbInfo(infoRes.database);
    } catch (err) {
      addToast(err.message || 'Failed to load history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, audience, format, addToast]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleSheetSetup = async () => {
    const next = !showSheetSetup;
    setShowSheetSetup(next);
    if (next && !appsScriptCode) {
      try {
        const res = await fetchAppsScriptTemplate();
        setAppsScriptCode(res.script || '');
      } catch (err) {
        addToast(err.message || 'Could not load Apps Script template.', 'error');
      }
    }
  };

  const handleCopyAppsScript = async () => {
    try {
      let code = appsScriptCode;
      if (!code) {
        const res = await fetchAppsScriptTemplate();
        code = res.script || '';
        setAppsScriptCode(code);
      }
      await navigator.clipboard.writeText(code);
      setCopiedScript(true);
      addToast('Copied Google Apps Script connector to clipboard.', 'success');
      setTimeout(() => setCopiedScript(false), 2000);
    } catch (err) {
      addToast(err.message || 'Failed to copy script.', 'error');
    }
  };

  const handleTestGoogleSheet = async () => {
    setTestingSheet(true);
    try {
      const payload = testWebhookUrl.trim()
        ? { webhookUrl: testWebhookUrl.trim(), secret: testSecret.trim() }
        : {};
      const res = await testGoogleSheetConnection(payload);
      setSheetStatusInfo(res.status);
      addToast(`Connected to "${res.status.spreadsheetName}".`, 'success');
    } catch (err) {
      addToast(err.message || 'Google Sheet connection test failed.', 'error');
    } finally {
      setTestingSheet(false);
    }
  };

  const handleSyncGoogleSheet = async () => {
    setSyncingSheet(true);
    try {
      const res = await syncAllToGoogleSheet();
      addToast(
        `Synced ${res.syncedCount} rows to "${res.spreadsheetName}".`,
        'success'
      );
      load();
    } catch (err) {
      addToast(err.message || 'Google Sheet sync failed.', 'error');
    } finally {
      setSyncingSheet(false);
    }
  };

  const handleDelete = async (id, name) => {
    try {
      await deleteHistoryDocument(id);
      setDocs((prev) => prev.filter((d) => d.id !== id));
      addToast(`Deleted "${name}".`, 'info');
    } catch (err) {
      addToast(err.message || 'Failed to delete document.', 'error');
    }
  };

  const handleBatchUpload = async (e) => {
    e.preventDefault();
    if (!batchFile) {
      addToast('Select a JSON or CSV file first.', 'error');
      return;
    }
    setRunningBatch(true);
    setBatchProgress(null);
    setBatchResult(null);
    try {
      const res = await uploadBatchFile(batchFile, (prog) => {
        setBatchProgress(prog);
      });
      setBatchResult(res.batch);
      addToast(
        `Batch complete: ${res.batch.succeeded}/${res.batch.total} saved to /${res.batch.outputDirectory}`,
        'success'
      );
      load();
    } catch (err) {
      addToast(err.message || 'Batch processing failed.', 'error');
    } finally {
      setRunningBatch(false);
    }
  };

  const downloadSampleBatch = (type) => {
    const subset = FALLBACK_SAMPLES.slice(0, 2);
    const content =
      type === 'csv'
        ? [
            'softwareName,keyFeatures,technicalDetails,targetAudience,docFormat,detailLevel,tone',
            ...subset.map(
              (s) =>
                `"${s.softwareName}","${s.keyFeatures.join('; ')}","${s.technicalDetails.replace(/"/g, '""')}","${s.targetAudience}","${s.docFormat}","${s.detailLevel}","${s.tone}"`
            ),
          ].join('\n')
        : JSON.stringify(subset, null, 2);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `docforge-sample-batch.${type}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#D9CFC7] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1A1614]">
            Generation History
          </h1>
          <p className="mt-1 text-sm text-[#5A4F48] font-medium">
            Every generated document is stored live in your connected Excel workbook database.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {dbInfo && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#A7D4B8] bg-[#DCF0E4] px-3 py-1.5 text-xs font-semibold text-[#134E2F]">
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {dbInfo.path} · {dbInfo.recordCount} rows
            </span>
          )}
          <a
            href={getExcelDbDownloadUrl()}
            download
            className="btn-secondary text-xs"
            title="Download live Excel database (.xlsx)"
          >
            <Download className="h-3.5 w-3.5 text-[#134E2F]" />
            Download Excel DB (.xlsx)
          </a>
          {dbInfo?.googleSheet?.configured ? (
            <button
              type="button"
              onClick={handleSyncGoogleSheet}
              disabled={syncingSheet}
              className="btn-primary text-xs"
              title="Push all Excel rows to your connected Google Sheet"
            >
              {syncingSheet ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sync Google Sheet
            </button>
          ) : null}
          <button
            type="button"
            onClick={toggleSheetSetup}
            className="btn-secondary text-xs"
          >
            <Link2 className="h-3.5 w-3.5 text-[#A89173]" />
            {dbInfo?.googleSheet?.configured ? 'Google Sheet Setup' : 'Connect Google Sheet'}
          </button>
        </div>
      </div>

      {showSheetSetup && (
        <section className="glass-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-[#1A1614] flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#A89173]" />
                Live Google Sheet Sync (Apps Script Web App)
              </h2>
              <p className="mt-1 text-xs text-[#5A4F48]">
                Mirror every generated, updated, and deleted document directly to a live Google Sheet without Google Cloud setup.
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                dbInfo?.googleSheet?.configured
                  ? 'border-[#A7D4B8] bg-[#DCF0E4] text-[#134E2F]'
                  : 'border-[#E5C97A] bg-[#FFF0CC] text-[#69460E]'
              }`}
            >
              {dbInfo?.googleSheet?.configured ? 'Configured in .env' : 'Not configured yet'}
            </span>
          </div>

          <ol className="list-decimal list-inside space-y-1.5 text-xs text-[#3A322D] bg-[#F9F8F6] border border-[#D9CFC7] rounded-lg p-4">
            <li>Open your Google Sheet and click <strong>Extensions &rarr; Apps Script</strong>.</li>
            <li>
              Click <strong>Copy Apps Script</strong> below, replace <code>Code.gs</code>, optionally set <code>SECRET_TOKEN</code>, and click <strong>Deploy &rarr; New deployment &rarr; Web app</strong> (Access: <em>Anyone</em>).
            </li>
            <li>
              Add the deployed <code>/exec</code> URL to <code>.env</code> as <code>GOOGLE_SHEET_WEBHOOK_URL=...</code> (and optional <code>GOOGLE_SHEET_SECRET=...</code>), then restart the server.
            </li>
          </ol>

          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={handleCopyAppsScript} className="btn-secondary text-xs">
              {copiedScript ? <Check className="h-3.5 w-3.5 text-[#134E2F]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedScript ? 'Copied Script!' : 'Copy Apps Script (Code.gs)'}
            </button>
            {dbInfo?.googleSheet?.configured && (
              <button
                type="button"
                onClick={handleSyncGoogleSheet}
                disabled={syncingSheet}
                className="btn-primary text-xs"
              >
                {syncingSheet ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Sync All {dbInfo.recordCount} Rows Now
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#E8E0D8]">
            <input
              type="url"
              value={testWebhookUrl}
              onChange={(e) => setTestWebhookUrl(e.target.value)}
              placeholder={
                dbInfo?.googleSheet?.configured
                  ? 'Leave blank to test .env URL, or paste new Web App URL...'
                  : 'Paste Google Apps Script /exec URL to test...'
              }
              className="input-field sm:col-span-2 text-xs"
            />
            <div className="flex gap-2">
              <input
                type="password"
                value={testSecret}
                onChange={(e) => setTestSecret(e.target.value)}
                placeholder="Optional secret"
                className="input-field text-xs flex-1"
              />
              <button
                type="button"
                onClick={handleTestGoogleSheet}
                disabled={testingSheet}
                className="btn-secondary text-xs shrink-0"
              >
                {testingSheet ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Test'}
              </button>
            </div>
          </div>

          {sheetStatusInfo && (
            <div className="rounded-lg border border-[#A7D4B8] bg-[#DCF0E4]/70 px-4 py-2.5 text-xs text-[#134E2F] flex flex-wrap items-center justify-between gap-2">
              <span>
                Connected to <strong>{sheetStatusInfo.spreadsheetName}</strong> ({sheetStatusInfo.documentCount} rows in Sheet)
              </span>
              {sheetStatusInfo.spreadsheetUrl && (
                <a
                  href={sheetStatusInfo.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold inline-flex items-center gap-1"
                >
                  Open Google Sheet <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </section>
      )}

      {/* Filters */}
      <div className="glass-card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="h-4 w-4 text-[#7E7269] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search saved documents"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search software name, features, or stack..."
            className="input-field pl-9"
          />
        </div>
        <select
          aria-label="Filter by target audience"
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          className="input-field"
        >
          <option value="All">All Audiences</option>
          <option value="Developers">Developers</option>
          <option value="End Users">End Users</option>
          <option value="Both">Both</option>
        </select>
        <select
          aria-label="Filter by format"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          className="input-field"
        >
          <option value="All">All Formats</option>
          <option value="README">README</option>
          <option value="User Guide">User Guide</option>
          <option value="API Reference">API Reference</option>
          <option value="Technical Design Doc">Technical Design Doc</option>
          <option value="FAQ Page">FAQ Page</option>
        </select>
      </div>

      {loading ? (
        <SkeletonLoader lines={4} />
      ) : docs.length === 0 ? (
        <div className="glass-card p-10 text-center text-sm text-[#7E7269]">
          No saved documents match your current filters. Generate documentation to populate history.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {docs.map((doc) => {
            const score = doc.verification?.accuracyScore ?? 0;
            return (
              <article
                key={doc.id}
                className="glass-card p-5 flex flex-col justify-between gap-4 hover:border-[#A89173] transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-[#1A1614]">
                        {doc.input?.softwareName}
                      </h2>
                      <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                        <span className="rounded bg-[#EFE9E3] border border-[#D9CFC7] px-2 py-0.5 font-semibold text-[#5A4F48]">
                          {doc.input?.docFormat}
                        </span>
                        <span className="rounded bg-[#F9F8F6] border border-[#D9CFC7] px-2 py-0.5 text-[#5A4F48]">
                          {doc.input?.targetAudience}
                        </span>
                        <span className="rounded bg-[#F9F8F6] border border-[#D9CFC7] px-2 py-0.5 text-[#5A4F48]">
                          Strategy {doc.input?.strategy || 'C'}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-bold ${
                        score >= 85
                          ? 'border-[#A7D4B8] bg-[#DCF0E4] text-[#134E2F]'
                          : score >= 65
                            ? 'border-[#E5C97A] bg-[#FFF0CC] text-[#69460E]'
                            : 'border-[#E8A7A7] bg-[#FADDDD] text-[#7A1A1A]'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {score}/100
                    </span>
                  </div>

                  <p className="mt-3 text-xs text-[#5A4F48] line-clamp-2">
                    {doc.input?.technicalDetails}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E8E0D8]">
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#7E7269]">
                    <Clock className="h-3.5 w-3.5" />
                    {new Date(doc.createdAt).toLocaleString()}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onReopenDocument(doc)}
                      className="btn-primary text-xs px-3 py-1.5"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Reopen
                    </button>
                    <a
                      href={getExportUrl(doc.id, 'md')}
                      download
                      className="btn-secondary text-xs px-2.5 py-1.5"
                      title="Download Markdown"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDelete(doc.id, doc.input?.softwareName)}
                      aria-label={`Delete ${doc.input?.softwareName}`}
                      className="btn-secondary text-xs px-2.5 py-1.5 text-[#7A1A1A] hover:bg-[#FADDDD]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Batch Mode Automation */}
      <section className="glass-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FolderOutput className="h-5 w-5 text-[#A89173]" />
              <h2 className="text-lg font-extrabold text-[#1A1614]">
                Batch Documentation Automation
              </h2>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-[#5A4F48]">
              Upload a <code className="font-mono">.xlsx</code>, <code className="font-mono">.json</code>, or <code className="font-mono">.csv</code> file of software descriptions to generate and store docs automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href={getSampleBatchExcelUrl()} download className="btn-secondary text-xs">
              Sample Excel (.xlsx)
            </a>
            <button type="button" onClick={() => downloadSampleBatch('json')} className="btn-secondary text-xs">
              Sample JSON
            </button>
            <button type="button" onClick={() => downloadSampleBatch('csv')} className="btn-secondary text-xs">
              Sample CSV
            </button>
          </div>
        </div>

        <form onSubmit={handleBatchUpload} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <label
            htmlFor="batch-file-input"
            className="flex-1 flex items-center gap-3 rounded-lg border-2 border-dashed border-[#C9B59C] bg-[#F9F8F6] hover:bg-[#EFE9E3] px-4 py-3 cursor-pointer transition-colors"
          >
            <FileUp className="h-5 w-5 text-[#A89173] shrink-0" />
            <span className="text-sm font-medium text-[#5A4F48] truncate">
              {batchFile ? batchFile.name : 'Choose a .xlsx, .json, or .csv batch file...'}
            </span>
            <input
              id="batch-file-input"
              type="file"
              accept=".xlsx,.json,.csv"
              onChange={(e) => setBatchFile(e.target.files?.[0] || null)}
              className="sr-only"
            />
          </label>
          <button type="submit" disabled={runningBatch} className="btn-primary">
            {runningBatch ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {runningBatch ? 'Processing Batch...' : 'Run Batch Generation'}
          </button>
        </form>

        {runningBatch && batchProgress && (
          <div className="rounded-lg border border-[#D9CFC7] bg-[#EFE9E3] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between font-semibold text-[#1A1614]">
              <span>
                Processing ({batchProgress.completed}/{batchProgress.total} completed) ·{' '}
                {batchProgress.softwareName}
              </span>
              <span className="font-mono">
                {Math.round((batchProgress.completed / Math.max(batchProgress.total, 1)) * 100)}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#D9CFC7] overflow-hidden">
              <div
                className="h-full bg-[#26201C] transition-all duration-300"
                style={{
                  width: `${Math.round((batchProgress.completed / Math.max(batchProgress.total, 1)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {batchResult && (
          <div className="rounded-lg border border-[#A7D4B8] bg-[#DCF0E4]/60 p-4 space-y-2 text-xs">
            <p className="font-bold text-[#134E2F]">
              Batch saved to <code>{batchResult.outputDirectory}</code> ({batchResult.succeeded}/
              {batchResult.total} succeeded)
            </p>
            <ul className="space-y-1 font-mono text-[#1A1614]">
              {batchResult.results.map((item) => (
                <li key={item.index}>
                  [{item.status.toUpperCase()}] {item.softwareName} —{' '}
                  {item.files ? item.files.join(', ') : item.errors?.join('; ')}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
