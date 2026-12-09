import { ArrowRight, History, Wand2 } from 'lucide-react';
import Hero from '../components/Hero.jsx';

export default function HomePage({ onNavigate }) {
  return (
    <div className="space-y-12 pb-8">
      <Hero
        onStartGenerating={() => onNavigate('generator')}
        onViewHistory={() => onNavigate('history')}
      />

      <section className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            {
              icon: Wand2,
              title: 'Interactive Documentation Generator',
              desc: 'Enter your software name, features, technical details, target audience, format, detail level, and tone to generate verified docs step by step.',
              cta: 'Open Generator',
              target: 'generator',
            },
            {
              icon: History,
              title: 'Saved History & Batch Automation',
              desc: 'Search and reopen previously generated documentation, download MD/HTML/PDF exports, or run JSON/CSV batch generation.',
              cta: 'Browse History',
              target: 'history',
            },
          ].map((card) => (
            <div
              key={card.title}
              className="glass-card p-6 flex flex-col justify-between hover:border-[#A89173] transition-colors"
            >
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFE9E3] border border-[#D9CFC7] text-[#A89173] mb-4">
                  <card.icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-[#1A1614]">
                  {card.title}
                </h3>
                <p className="mt-2 text-sm text-[#5A4F48] leading-relaxed">
                  {card.desc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(card.target)}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#5A4F48] hover:text-[#1A1614]"
              >
                {card.cta}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
