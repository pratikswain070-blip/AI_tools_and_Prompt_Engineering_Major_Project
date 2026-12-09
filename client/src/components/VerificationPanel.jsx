import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  XCircle,
} from 'lucide-react';
import AccuracyGauge from './AccuracyGauge.jsx';

export default function VerificationPanel({ verification, sourceOfTruth }) {
  const [showJson, setShowJson] = useState(false);

  if (!verification) return null;

  const {
    accuracyScore = 0,
    summary = '',
    supportedClaims = [],
    unclearClaims = [],
    unsupportedClaims = [],
    missingFeatures = [],
  } = verification;

  return (
    <div className="space-y-6">
      {/* Top Overview + Gauge */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-stretch">
        <AccuracyGauge score={accuracyScore} />

        <div className="md:col-span-3 rounded-xl border border-[#D9CFC7] bg-[#EFE9E3] p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#1A1614]">
              Audit Summary (Step 5 Fact-Check)
            </h3>
            <p className="mt-1.5 text-sm text-[#5A4F48] leading-relaxed">
              {summary}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-lg border border-[#A7D4B8] bg-[#DCF0E4] px-3 py-2">
              <span className="block text-[#134E2F] font-extrabold text-base">
                {supportedClaims.length}
              </span>
              <span className="text-[#134E2F] font-semibold">Verified Claims</span>
            </div>
            <div className="rounded-lg border border-[#E5C97A] bg-[#FFF0CC] px-3 py-2">
              <span className="block text-[#69460E] font-extrabold text-base">
                {unclearClaims.length}
              </span>
              <span className="text-[#69460E] font-semibold">Unclear / Partial</span>
            </div>
            <div className="rounded-lg border border-[#E8A7A7] bg-[#FADDDD] px-3 py-2">
              <span className="block text-[#7A1A1A] font-extrabold text-base">
                {unsupportedClaims.length}
              </span>
              <span className="text-[#7A1A1A] font-semibold">Unsupported</span>
            </div>
            <div className="rounded-lg border border-[#D9CFC7] bg-white px-3 py-2">
              <span className="block text-[#1A1614] font-extrabold text-base">
                {missingFeatures.length}
              </span>
              <span className="text-[#5A4F48] font-semibold">Missing Features</span>
            </div>
          </div>
        </div>
      </div>

      {/* Claims Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Green: Supported */}
        <div className="rounded-xl border border-[#A7D4B8] bg-[#DCF0E4]/45 p-4">
          <div className="flex items-center gap-2 text-[#134E2F] font-bold text-sm mb-3">
            <CheckCircle2 className="h-4 w-4" />
            <span>Verified Claims ({supportedClaims.length})</span>
          </div>
          <ul className="space-y-2.5 text-xs">
            {supportedClaims.length === 0 && (
              <li className="text-[#7E7269]">No verified claims recorded.</li>
            )}
            {supportedClaims.map((item, idx) => (
              <li
                key={idx}
                className="rounded-lg bg-white border border-[#A7D4B8] p-2.5"
              >
                <p className="font-semibold text-[#1A1614]">{item.claim}</p>
                <p className="mt-1 font-mono text-[11px] text-[#134E2F]">
                  Source: {item.sourceRef || 'Input'} · {item.section || 'Docs'}
                </p>
              </li>
            ))}
          </ul>
        </div>

        {/* Amber: Unclear */}
        <div className="rounded-xl border border-[#E5C97A] bg-[#FFF0CC]/45 p-4">
          <div className="flex items-center gap-2 text-[#69460E] font-bold text-sm mb-3">
            <HelpCircle className="h-4 w-4" />
            <span>Unclear / Extrapolated ({unclearClaims.length})</span>
          </div>
          <ul className="space-y-2.5 text-xs">
            {unclearClaims.length === 0 && (
              <li className="text-[#7E7269]">No unclear claims detected.</li>
            )}
            {unclearClaims.map((item, idx) => (
              <li
                key={idx}
                className="rounded-lg bg-white border border-[#E5C97A] p-2.5"
              >
                <p className="font-semibold text-[#1A1614]">{item.claim}</p>
                <p className="mt-1 text-[#69460E]">{item.reason}</p>
              </li>
            ))}
          </ul>
        </div>

        {/* Red: Unsupported */}
        <div className="rounded-xl border border-[#E8A7A7] bg-[#FADDDD]/45 p-4">
          <div className="flex items-center gap-2 text-[#7A1A1A] font-bold text-sm mb-3">
            <XCircle className="h-4 w-4" />
            <span>Unsupported / Hallucinated ({unsupportedClaims.length})</span>
          </div>
          <ul className="space-y-2.5 text-xs">
            {unsupportedClaims.length === 0 && (
              <li className="text-[#134E2F] font-semibold">
                Zero hallucinations detected!
              </li>
            )}
            {unsupportedClaims.map((item, idx) => (
              <li
                key={idx}
                className="rounded-lg bg-white border border-[#E8A7A7] p-2.5"
              >
                <p className="font-semibold text-[#1A1614]">{item.claim}</p>
                <p className="mt-1 text-[#7A1A1A]">{item.reason}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Missing Features */}
      {missingFeatures.length > 0 && (
        <div className="rounded-xl border border-[#E3B592] bg-[#FDEEE4] p-4">
          <div className="flex items-center gap-2 text-[#763210] font-bold text-sm mb-2">
            <AlertTriangle className="h-4 w-4" />
            <span>Missing Input Features ({missingFeatures.length})</span>
          </div>
          <ul className="list-disc pl-5 text-xs space-y-1 text-[#5A4F48]">
            {missingFeatures.map((m, i) => (
              <li key={i}>
                <strong>{m.featureId || m.name}:</strong> {m.note || m.name}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Source of Truth JSON Inspector */}
      {sourceOfTruth && (
        <div className="rounded-xl border border-[#D9CFC7] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowJson((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-xs font-bold text-[#1A1614] bg-[#EFE9E3] hover:bg-[#E8E1D9]"
          >
            <span>Inspect Step 1 Extracted Source-of-Truth JSON</span>
            {showJson ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showJson && (
            <pre className="p-4 text-xs font-mono overflow-x-auto bg-[#1A1614] text-[#E8D5BD]">
              {JSON.stringify(sourceOfTruth, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
