import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FileArchive,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  analyzeCodeZipUpload,
  fetchSamples,
  generateWithStream,
  regenerateDocSection,
} from '../api/client.js';
import OutputViewer from '../components/OutputViewer.jsx';
import SkeletonLoader from '../components/SkeletonLoader.jsx';
import Stepper from '../components/Stepper.jsx';
import { FALLBACK_SAMPLES } from '../data/samples.js';
import { useToast } from '../hooks/useToast.jsx';

const DETAIL_LEVELS = ['Beginner', 'Intermediate', 'Expert'];
const AUDIENCES = ['Developers', 'End Users', 'Both'];
const FORMATS = [
  'README',
  'User Guide',
  'API Reference',
  'Technical Design Doc',
  'FAQ Page',
];
const TONES = ['Formal', 'Friendly', 'Concise'];
const STRATEGIES = [
  { id: 'A', label: 'Prompt A — Basic Zero-Shot' },
  { id: 'B', label: 'Prompt B — Structured (RCTFC)' },
  { id: 'C', label: 'Prompt C — Structured + Few-Shot + CoT' },
];

export default function GeneratorPage({ activeDocument, setActiveDocument }) {
  const { addToast } = useToast();
  const [samples, setSamples] = useState(FALLBACK_SAMPLES);
  const [selectedSampleId, setSelectedSampleId] = useState(FALLBACK_SAMPLES[0].id);

  const [softwareName, setSoftwareName] = useState('');
  const [keyFeatures, setKeyFeatures] = useState([]);
  const [featureDraft, setFeatureDraft] = useState('');
  const [technicalDetails, setTechnicalDetails] = useState('');
  const [targetAudience, setTargetAudience] = useState('Both');
  const [docFormat, setDocFormat] = useState('README');
  const [detailIndex, setDetailIndex] = useState(1);
  const [tone, setTone] = useState('Formal');
  const [strategy, setStrategy] = useState('C');

  const [formErrors, setFormErrors] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAnalyzingZip, setIsAnalyzingZip] = useState(false);
  const [zipSummary, setZipSummary] = useState(null);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [stepsState, setStepsState] = useState({});
  const lastSyncedDocIdRef = useRef(null);
  const zipInputRef = useRef(null);

  useEffect(() => {
    fetchSamples()
      .then((res) => {
        if (Array.isArray(res.samples) && res.samples.length > 0) {
          setSamples(res.samples);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (activeDocument?.id && activeDocument.id !== lastSyncedDocIdRef.current && activeDocument?.input) {
      lastSyncedDocIdRef.current = activeDocument.id;
      const inp = activeDocument.input;
      setSoftwareName(inp.softwareName || '');
      setKeyFeatures(Array.isArray(inp.keyFeatures) ? inp.keyFeatures : []);
      setTechnicalDetails(inp.technicalDetails || '');
      setTargetAudience(inp.targetAudience || 'Both');
      setDocFormat(inp.docFormat || 'README');
      const idx = DETAIL_LEVELS.indexOf(inp.detailLevel);
      setDetailIndex(idx >= 0 ? idx : 1);
      setTone(inp.tone || 'Formal');
      setStrategy(inp.strategy || 'C');
    }
  }, [activeDocument]);

  const handleClearForm = () => {
    lastSyncedDocIdRef.current = null;
    setSoftwareName('');
    setKeyFeatures([]);
    setFeatureDraft('');
    setTechnicalDetails('');
    setTargetAudience('Both');
    setDocFormat('README');
    setDetailIndex(1);
    setTone('Formal');
    setStrategy('C');
    setFormErrors([]);
    setStepsState({});
    setZipSummary(null);
    if (zipInputRef.current) zipInputRef.current.value = '';
    setActiveDocument(null);
    addToast('Form cleared. Ready for your custom software description.', 'info');
  };

  const handleZipChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAnalyzingZip(true);
    setFormErrors([]);
    try {
      const { extracted } = await analyzeCodeZipUpload(file);
      setSoftwareName(extracted.softwareName || '');
      setKeyFeatures(Array.isArray(extracted.keyFeatures) ? extracted.keyFeatures : []);
      setFeatureDraft('');
      setTechnicalDetails(extracted.technicalDetails || '');
      setZipSummary({
        filename: file.name,
        filesAnalyzed: extracted.filesAnalyzed,
        totalFilesInZip: extracted.totalFilesInZip,
      });
      addToast(
        `Extracted context from ${file.name} (${extracted.filesAnalyzed} files analyzed).`,
        'success'
      );
    } catch (err) {
      setFormErrors([err.message || 'Failed to analyze ZIP archive.']);
      addToast(err.message || 'Failed to analyze ZIP archive.', 'error');
    } finally {
      setIsAnalyzingZip(false);
    }
  };

  const clearZipAttachment = () => {
    setZipSummary(null);
    if (zipInputRef.current) zipInputRef.current.value = '';
  };

  const handleLoadSample = (idToLoad = selectedSampleId) => {
    const sample = samples.find((s) => s.id === idToLoad) || samples[0];
    if (!sample) return;
    setSoftwareName(sample.softwareName);
    setKeyFeatures(sample.keyFeatures);
    setTechnicalDetails(sample.technicalDetails);
    setTargetAudience(sample.targetAudience);
    setDocFormat(sample.docFormat);
    const idx = DETAIL_LEVELS.indexOf(sample.detailLevel);
    setDetailIndex(idx >= 0 ? idx : 1);
    setTone(sample.tone);
    setFormErrors([]);
    addToast(`Loaded sample: ${sample.softwareName}`, 'info');
  };

  const addFeatureChip = () => {
    const lines = featureDraft
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    setKeyFeatures((prev) => [...prev, ...lines]);
    setFeatureDraft('');
  };

  const removeFeatureChip = (idx) => {
    setKeyFeatures((prev) => prev.filter((_, i) => i !== idx));
  };

  const validate = () => {
    const errs = [];
    if (softwareName.trim().length < 2) {
      errs.push('Software name must be at least 2 characters.');
    }
    const draftLines = featureDraft
      .split(/\r?\n|;/)
      .map((l) => l.trim())
      .filter(Boolean);
    const effectiveFeatures = [...keyFeatures, ...draftLines];
    if (effectiveFeatures.length === 0) {
      errs.push('Add at least one key feature.');
    }
    if (technicalDetails.trim().length < 15) {
      errs.push('Technical details must be at least 15 characters.');
    }
    return { errs, effectiveFeatures };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const { errs, effectiveFeatures } = validate();
    if (errs.length > 0) {
      setFormErrors(errs);
      return;
    }

    if (featureDraft.trim()) {
      setKeyFeatures(effectiveFeatures);
      setFeatureDraft('');
    }

    setFormErrors([]);
    setActiveDocument(null);
    lastSyncedDocIdRef.current = null;
    setIsGenerating(true);
    setStepsState({});

    const payload = {
      softwareName: softwareName.trim(),
      keyFeatures: effectiveFeatures,
      technicalDetails: technicalDetails.trim(),
      targetAudience,
      docFormat,
      detailLevel: DETAIL_LEVELS[detailIndex],
      tone,
      strategy,
    };

    try {
      const doc = await generateWithStream(payload, (stepEvt) => {
        setStepsState((prev) => ({
          ...prev,
          [stepEvt.key]: {
            status: stepEvt.status,
            durationMs: stepEvt.durationMs,
          },
        }));
      });
      lastSyncedDocIdRef.current = doc.id || null;
      setActiveDocument(doc);
      addToast(
        `Documentation generated & verified (${doc.verification?.accuracyScore ?? 0}/100).`,
        'success'
      );
    } catch (err) {
      setFormErrors([err.message || 'Generation failed.']);
      addToast(err.message || 'Generation failed.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRegenerateSection = async (sectionKey) => {
    if (!activeDocument) return;
    setIsRegenerating(true);
    try {
      const { document } = await regenerateDocSection({
        documentId: activeDocument.id,
        sectionKey,
        existingDoc: activeDocument,
      });
      setActiveDocument(document);
      addToast(`Regenerated "${sectionKey}" and updated verification score.`, 'success');
    } catch (err) {
      addToast(err.message || 'Failed to regenerate section.', 'error');
    } finally {
      setIsRegenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Page Header + Sample Loader */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#D9CFC7] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1A1614]">
            Documentation Generator
          </h1>
          <p className="mt-1 text-sm text-[#5A4F48] font-medium">
            Configure your software spec and watch the 6-step prompt chain build and verify your docs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="sample-select" className="sr-only">
            Choose sample software
          </label>
          <select
            id="sample-select"
            value={selectedSampleId}
            onChange={(e) => setSelectedSampleId(e.target.value)}
            className="input-field w-auto py-2 text-xs font-semibold"
          >
            {samples.map((s) => (
              <option key={s.id} value={s.id}>
                {s.softwareName} ({s.docFormat})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleLoadSample(selectedSampleId)}
            className="btn-secondary text-xs"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#A89173]" />
            Load Sample Input
          </button>
          <button
            type="button"
            onClick={handleClearForm}
            className="btn-secondary text-xs"
            title="Clear form and previous output"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#5A4F48]" />
            Clear Form
          </button>
        </div>
      </div>

      {/* Input Form */}
      <form onSubmit={handleSubmit} noValidate className="glass-card p-6 space-y-6">
        {formErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-lg border border-[#E8A7A7] bg-[#FADDDD] p-4 text-sm text-[#7A1A1A] flex items-start gap-2.5"
          >
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <ul className="list-disc pl-4 space-y-0.5 font-medium">
              {formErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Optional Code ZIP Upload */}
        <div className="rounded-lg border border-dashed border-[#C9B59C] bg-[#EFE9E3]/55 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white border border-[#D9CFC7] text-[#A89173]">
              {isAnalyzingZip ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileArchive className="h-4 w-4" />
              )}
            </div>
            <div>
              <p className="text-xs sm:text-sm font-bold text-[#1A1614]">
                Upload Code ZIP{' '}
                <span className="font-normal text-[#7E7269]">(Optional · max 10 MB)</span>
              </p>
              {zipSummary ? (
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#134E2F]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Imported {zipSummary.filename} ({zipSummary.filesAnalyzed} source files scanned)
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-[#5A4F48]">
                  Automatically extract software name, features, stack, and routes from a project .zip file.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {zipSummary && (
              <button
                type="button"
                onClick={clearZipAttachment}
                className="btn-secondary text-xs py-1.5"
              >
                Remove ZIP
              </button>
            )}
            <label
              htmlFor="code-zip-input"
              className={`btn-secondary text-xs py-1.5 cursor-pointer ${
                isAnalyzingZip ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              {isAnalyzingZip ? 'Analyzing ZIP...' : zipSummary ? 'Replace .zip' : 'Choose .zip File'}
              <input
                ref={zipInputRef}
                id="code-zip-input"
                type="file"
                accept=".zip"
                onChange={handleZipChange}
                disabled={isAnalyzingZip || isGenerating}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Column */}
          <div className="space-y-5">
            <div>
              <label
                htmlFor="software-name"
                className="block text-sm font-bold text-[#1A1614] mb-1.5"
              >
                Software Name <span className="text-[#7A1A1A]">*</span>
              </label>
              <input
                id="software-name"
                type="text"
                value={softwareName}
                onChange={(e) => setSoftwareName(e.target.value)}
                placeholder="e.g., PulseQueue, VaultLite, MediTrack Portal"
                className="input-field"
                required
              />
            </div>

            <div>
              <label
                htmlFor="feature-input"
                className="block text-sm font-bold text-[#1A1614] mb-1.5"
              >
                Key Features <span className="text-[#7A1A1A]">*</span>{' '}
                <span className="text-xs font-normal text-[#7E7269]">
                  (add chips or paste lines)
                </span>
              </label>

              <div className="flex gap-2">
                <input
                  id="feature-input"
                  type="text"
                  value={featureDraft}
                  onChange={(e) => setFeatureDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addFeatureChip();
                    }
                  }}
                  placeholder="Type a feature and press Enter or Add..."
                  className="input-field"
                />
                <button
                  type="button"
                  onClick={addFeatureChip}
                  className="btn-secondary shrink-0"
                  aria-label="Add feature chip"
                >
                  <Plus className="h-4 w-4" />
                  Add
                </button>
              </div>

              {keyFeatures.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {keyFeatures.map((feat, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#D9CFC7] bg-[#EFE9E3] px-2.5 py-1 text-xs font-medium text-[#1A1614]"
                    >
                      <span>{feat}</span>
                      <button
                        type="button"
                        onClick={() => removeFeatureChip(idx)}
                        aria-label={`Remove feature ${feat}`}
                        className="rounded hover:bg-[#D9CFC7] p-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="technical-details"
                className="block text-sm font-bold text-[#1A1614] mb-1.5"
              >
                Technical Details <span className="text-[#7A1A1A]">*</span>
              </label>
              <textarea
                id="technical-details"
                rows={6}
                value={technicalDetails}
                onChange={(e) => setTechnicalDetails(e.target.value)}
                placeholder="Tech stack, APIs, endpoints, architecture, env vars, runtime requirements..."
                className="input-field font-mono text-xs sm:text-sm"
                required
              />
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="target-audience"
                  className="block text-sm font-bold text-[#1A1614] mb-1.5"
                >
                  Target Audience
                </label>
                <select
                  id="target-audience"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="input-field"
                >
                  {AUDIENCES.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="doc-format"
                  className="block text-sm font-bold text-[#1A1614] mb-1.5"
                >
                  Documentation Format
                </label>
                <select
                  id="doc-format"
                  value={docFormat}
                  onChange={(e) => setDocFormat(e.target.value)}
                  className="input-field"
                >
                  {FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Detail Level Slider */}
            <div className="rounded-lg border border-[#D9CFC7] p-4 bg-[#EFE9E3]/70">
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="detail-slider"
                  className="text-sm font-bold text-[#1A1614]"
                >
                  Detail Level
                </label>
                <span className="rounded bg-[#C9B59C] px-2.5 py-0.5 text-xs font-extrabold text-[#1A1614]">
                  {DETAIL_LEVELS[detailIndex]}
                </span>
              </div>
              <input
                id="detail-slider"
                type="range"
                min={0}
                max={2}
                step={1}
                value={detailIndex}
                onChange={(e) => setDetailIndex(Number(e.target.value))}
                className="w-full accent-[#26201C] cursor-pointer"
              />
              <div className="mt-1.5 flex justify-between text-xs text-[#7E7269]">
                {DETAIL_LEVELS.map((lvl, idx) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setDetailIndex(idx)}
                    className={
                      detailIndex === idx ? 'font-bold text-[#1A1614]' : ''
                    }
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Tone */}
            <div>
              <span className="block text-sm font-bold text-[#1A1614] mb-1.5">
                Tone
              </span>
              <div className="grid grid-cols-3 gap-2">
                {TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTone(t)}
                    aria-pressed={tone === t}
                    className={`rounded-lg border py-2 text-xs sm:text-sm font-semibold transition-colors ${
                      tone === t
                        ? 'border-[#26201C] bg-[#26201C] text-[#F9F8F6]'
                        : 'border-[#D9CFC7] bg-[#F9F8F6] text-[#5A4F48] hover:bg-[#EFE9E3]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Prompt Strategy */}
            <div>
              <label
                htmlFor="prompt-strategy"
                className="block text-sm font-bold text-[#1A1614] mb-1.5"
              >
                Prompt Engineering Strategy
              </label>
              <select
                id="prompt-strategy"
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                className="input-field"
              >
                {STRATEGIES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#D9CFC7]">
          <button type="submit" disabled={isGenerating} className="btn-primary px-6 py-2.5">
            {isGenerating ? (
              <>
                <Sparkles className="h-4 w-4 animate-spin" />
                Running Prompt Chain...
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                Generate &amp; Verify Docs
              </>
            )}
          </button>
        </div>
      </form>

      {/* Live Stepper */}
      {(isGenerating || Object.keys(stepsState).length > 0) && (
        <Stepper stepsState={stepsState} />
      )}

      {/* Loading Skeleton or Output */}
      {isGenerating && !activeDocument && <SkeletonLoader lines={6} />}

      {activeDocument && (
        <OutputViewer
          doc={activeDocument}
          onRegenerateSection={handleRegenerateSection}
          isRegenerating={isRegenerating}
        />
      )}
    </div>
  );
}
