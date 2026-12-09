import { motion } from 'framer-motion';

export default function AccuracyGauge({ score = 0 }) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const tone =
    clamped >= 85
      ? { stroke: '#2D6A4F', text: 'text-[#134E2F]', label: 'High Grounding' }
      : clamped >= 65
        ? { stroke: '#B45309', text: 'text-[#69460E]', label: 'Moderate Review' }
        : { stroke: '#9B2C2C', text: 'text-[#7A1A1A]', label: 'Hallucination Risk' };

  return (
    <div className="flex flex-col items-center justify-center p-4 rounded-xl border border-[#D9CFC7] bg-[#EFE9E3]">
      <div className="relative h-28 w-28">
        <svg
          className="h-28 w-28 -rotate-90"
          viewBox="0 0 112 112"
          role="img"
          aria-label={`Accuracy score ${clamped} out of 100`}
        >
          <circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            className="text-[#D9CFC7]"
          />
          <motion.circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            stroke={tone.stroke}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-2xl font-extrabold font-mono ${tone.text}`}>{clamped}</span>
          <span className="text-[10px] uppercase tracking-wider text-[#7E7269]">
            / 100
          </span>
        </div>
      </div>
      <span className={`mt-2 text-xs font-bold ${tone.text}`}>{tone.label}</span>
    </div>
  );
}
