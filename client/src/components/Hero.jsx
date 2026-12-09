import { motion } from 'framer-motion';
import { ArrowRight, BookOpen, History, Layers, ShieldCheck, Sparkles } from 'lucide-react';

export default function Hero({ onStartGenerating, onViewHistory }) {
  return (
    <section className="relative overflow-hidden py-14 sm:py-20">
      {/* Subtle Warm Sand Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-[360px] w-[720px] rounded-full bg-gradient-to-r from-[#C9B59C]/25 via-[#EFE9E3]/40 to-[#C9B59C]/20 blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative mx-auto max-w-4xl text-center px-4"
      >
        <div className="inline-flex items-center gap-2 rounded-md border border-[#D9CFC7] bg-[#EFE9E3] px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#5A4F48] mb-6">
          <Sparkles className="h-3.5 w-3.5 text-[#A89173]" />
          <span>AI Technical Documentation Assistant</span>
        </div>

        <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#1A1614] leading-[1.1]">
          Turn rough specs into{' '}
          <span className="underline decoration-[#C9B59C] decoration-4 underline-offset-8 text-[#5A4F48]">
            verified documentation
          </span>
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-base sm:text-lg text-[#5A4F48] leading-relaxed font-medium">
          DocForge AI converts raw software descriptions into developer-ready technical docs,
          plain-language user guides, and grounded FAQs—then verifies every claim against your
          source details.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={onStartGenerating} className="btn-primary px-6 py-3 text-base">
            Generate Documentation
            <ArrowRight className="h-4 w-4" />
          </button>
          <button type="button" onClick={onViewHistory} className="btn-secondary px-5 py-3 text-base">
            <History className="h-4 w-4 text-[#A89173]" />
            View Saved History
          </button>
        </div>

        <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
          {[
            {
              icon: Layers,
              title: 'Dual-Audience Output',
              desc: 'Produces both developer technical docs and plain-language user instructions from one input.',
            },
            {
              icon: ShieldCheck,
              title: 'Built-In Fact Verification',
              desc: 'Cross-checks generated claims against your source specification with an accuracy gauge.',
            },
            {
              icon: BookOpen,
              title: 'Instant Multi-Format Export',
              desc: 'Download generated documentation directly in Markdown, HTML, or PDF formats.',
            },
          ].map((item) => (
            <div key={item.title} className="glass-card p-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#EFE9E3] border border-[#D9CFC7] mb-3">
                <item.icon className="h-4 w-4 text-[#A89173]" />
              </div>
              <h2 className="text-sm font-bold text-[#1A1614]">{item.title}</h2>
              <p className="mt-1.5 text-xs text-[#5A4F48] leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </motion.div>
    </section>
  );
}
