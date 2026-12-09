import { ShieldCheck } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="mt-16 border-t border-[#D9CFC7] py-8">
      <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 text-xs text-[#7E7269]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#A89173]" />
          <span>
            <strong className="font-bold text-[#1A1614]">DocForge AI</strong> — AI &amp; Prompt Engineering Case Study
          </span>
        </div>
        <p>6-Step Prompt Chaining · Source-of-Truth Grounding · Automated Claim Verification</p>
      </div>
    </footer>
  );
}
