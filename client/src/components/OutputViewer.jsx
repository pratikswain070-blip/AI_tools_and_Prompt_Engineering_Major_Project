import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { getExportUrl } from '../api/client.js';
import { useToast } from '../hooks/useToast.jsx';
import MarkdownRenderer from './MarkdownRenderer.jsx';
import VerificationPanel from './VerificationPanel.jsx';

export default function OutputViewer({ doc, onRegenerateSection, isRegenerating }) {
  const [activeTab, setActiveTab] = useState('assembled');
  const [copiedAll, setCopiedAll] = useState(false);
  const { addToast } = useToast();

  useEffect(() => {
    if (doc?.id || doc?.input?.docFormat) {
      setActiveTab('assembled');
    }
  }, [doc?.id, doc?.input?.docFormat]);

  if (!doc) return null;

  const formatLabel = doc.input?.docFormat || 'README';
  const tabs = [
    { id: 'assembled', label: `${formatLabel} Output`, regenKey: 'assembled' },
    { id: 'technical', label: 'Technical Document', regenKey: 'technical' },
    { id: 'userGuide', label: 'User Guide', regenKey: 'userGuide' },
    { id: 'faq', label: 'FAQ', regenKey: 'faq' },
    { id: 'verification', label: 'Verification Report', regenKey: null },
  ];

  const currentTabMeta = tabs.find((t) => t.id === activeTab) || tabs[0];

  const getCurrentMarkdown = () => {
    if (activeTab === 'technical') return doc.sections?.technical || '';
    if (activeTab === 'userGuide') return doc.sections?.userGuide || '';
    if (activeTab === 'faq') return doc.sections?.faq || '';
    if (activeTab === 'assembled') return doc.sections?.assembled || '';
    return JSON.stringify(doc.verification, null, 2);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(getCurrentMarkdown());
    setCopiedAll(true);
    addToast('Copied active section to clipboard.', 'success');
    setTimeout(() => setCopiedAll(false), 1800);
  };

  return (
    <section className="glass-card overflow-hidden" aria-label="Generated Documentation Output">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#D9CFC7] p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold text-[#1A1614]">
              {doc.input?.softwareName}
            </h2>
            <span className="rounded bg-[#EFE9E3] border border-[#D9CFC7] px-2.5 py-0.5 text-xs font-bold text-[#5A4F48]">
              {doc.input?.docFormat}
            </span>
            <span className="rounded bg-[#F9F8F6] border border-[#D9CFC7] px-2.5 py-0.5 text-xs font-semibold text-[#5A4F48]">
              {doc.input?.targetAudience}
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-[#A7D4B8] bg-[#DCF0E4] px-2.5 py-0.5 text-xs font-bold text-[#134E2F]">
              <ShieldCheck className="h-3.5 w-3.5" />
              {doc.verification?.accuracyScore ?? 0}/100 Verified
            </span>
          </div>
          <p className="mt-1 text-xs text-[#7E7269] font-mono">
            Strategy {doc.input?.strategy || 'C'} · {doc.metadata?.model || 'Claude'} ·{' '}
            {doc.metadata?.totalDurationMs ? `${(doc.metadata.totalDurationMs / 1000).toFixed(1)}s` : ''}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {currentTabMeta.regenKey && onRegenerateSection && (
            <button
              type="button"
              disabled={isRegenerating}
              onClick={() => onRegenerateSection(currentTabMeta.regenKey)}
              className="btn-secondary text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
              {isRegenerating ? 'Regenerating...' : 'Regenerate Section'}
            </button>
          )}

          <button type="button" onClick={handleCopy} className="btn-secondary text-xs">
            {copiedAll ? <Check className="h-3.5 w-3.5 text-[#134E2F]" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedAll ? 'Copied' : 'Copy'}
          </button>

          {doc.id && (
            <div className="flex items-center gap-1.5">
              {['md', 'html', 'pdf'].map((fmt) => (
                <a
                  key={fmt}
                  href={getExportUrl(doc.id, fmt)}
                  download
                  className="btn-secondary text-xs uppercase"
                  title={`Download ${fmt.toUpperCase()}`}
                >
                  <Download className="h-3.5 w-3.5" />
                  {fmt}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Documentation Sections"
        className="flex overflow-x-auto border-b border-[#D9CFC7] bg-[#EFE9E3]/75 px-4 pt-2 gap-1"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap rounded-t-lg px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition-colors ${
                active
                  ? 'border-[#26201C] text-[#1A1614] bg-white'
                  : 'border-transparent text-[#5A4F48] hover:text-[#1A1614]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {tab.id === 'verification' ? (
                  <ShieldCheck className="h-3.5 w-3.5" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="p-5 sm:p-7">
        {activeTab === 'verification' ? (
          <VerificationPanel verification={doc.verification} sourceOfTruth={doc.sourceOfTruth} />
        ) : (
          <MarkdownRenderer content={getCurrentMarkdown()} />
        )}
      </div>
    </section>
  );
}
