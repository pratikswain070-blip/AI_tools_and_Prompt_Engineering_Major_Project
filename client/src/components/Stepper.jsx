import { CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react';
import { motion } from 'framer-motion';

export const DEFAULT_STEPS = [
  { step: 1, key: 'analysis', label: 'Input Analysis', desc: 'Extract Source of Truth JSON' },
  { step: 2, key: 'technical', label: 'Technical Doc', desc: 'Architecture, stack & APIs' },
  { step: 3, key: 'userGuide', label: 'User Guide', desc: 'Plain-language instructions' },
  { step: 4, key: 'faq', label: 'FAQ Generation', desc: '6–10 grounded Q&A pairs' },
  { step: 5, key: 'verification', label: 'Verification', desc: 'Fact-check claims vs. source' },
  { step: 6, key: 'assembly', label: 'Final Assembly', desc: 'Merge format + TOC' },
];

export default function Stepper({ stepsState }) {
  return (
    <div className="glass-card p-5" aria-label="Prompt Chaining Pipeline Progress">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-bold text-[#1A1614]">
          Prompt-Chaining Pipeline
        </h3>
        <span className="text-xs font-mono text-[#7E7269]">
          6 sequential steps
        </span>
      </div>

      <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        {DEFAULT_STEPS.map((meta) => {
          const current = stepsState[meta.key] || { status: 'pending' };
          const { status, durationMs } = current;

          const borderTone =
            status === 'done'
              ? 'border-[#A7D4B8] bg-[#DCF0E4]/65'
              : status === 'running'
                ? 'border-[#A89173] bg-[#EFE9E3] shadow-sm'
                : status === 'error'
                  ? 'border-[#E8A7A7] bg-[#FADDDD]/70'
                  : 'border-[#D9CFC7] bg-[#F9F8F6]';

          return (
            <motion.li
              key={meta.key}
              layout
              className={`rounded-lg border p-3 transition-colors ${borderTone}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-[#5A4F48]">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#C9B59C] text-[#1A1614] text-[10px]">
                    {meta.step}
                  </span>
                  STEP
                </span>
                {status === 'done' && <CheckCircle2 className="h-4 w-4 text-[#2D6A4F]" />}
                {status === 'running' && (
                  <Loader2 className="h-4 w-4 text-[#A89173] animate-spin" />
                )}
                {status === 'error' && <XCircle className="h-4 w-4 text-[#7A1A1A]" />}
                {status === 'pending' && <Circle className="h-4 w-4 text-[#C9B59C]" />}
              </div>

              <p className="mt-1.5 text-xs font-bold text-[#1A1614]">
                {meta.label}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5A4F48] leading-snug">
                {meta.desc}
              </p>
              {typeof durationMs === 'number' && (
                <p className="mt-1.5 text-[10px] font-mono font-semibold text-[#134E2F]">
                  {durationMs} ms
                </p>
              )}
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}
