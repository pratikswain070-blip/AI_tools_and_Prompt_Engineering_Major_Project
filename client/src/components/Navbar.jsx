import { useState } from 'react';
import {
  FileCode2,
  Menu,
  Sparkles,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'home', label: 'Home' },
  { id: 'generator', label: 'Generator' },
  { id: 'history', label: 'History' },
];

export default function Navbar({ activePage, onNavigate, serverStatus }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (id) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b-2 border-[#D9CFC7] bg-[#F9F8F6]/90 backdrop-blur-xl">
      <nav
        aria-label="Primary Navigation"
        className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8"
      >
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 rounded-lg text-left"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#26201C] text-[#F9F8F6] border border-[#26201C] shadow-sm">
            <FileCode2 className="h-5 w-5" />
          </span>
          <div>
            <span className="block text-sm font-extrabold tracking-tight text-[#1A1614]">
              DocForge AI
            </span>
            <span className="block text-[11px] font-medium text-[#5A4F48]">
              Technical Documentation Assistant
            </span>
          </div>
        </button>

        {/* Desktop Nav */}
        <div className="hidden md:flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#EFE9E3] text-[#1A1614] border border-[#D9CFC7]'
                    : 'text-[#5A4F48] hover:bg-[#EFE9E3]/70 hover:text-[#1A1614]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {serverStatus && (
            <span
              title={
                serverStatus.demoMode
                  ? 'Running in deterministic Demo Mode'
                  : serverStatus.apiKeyConfigured
                    ? `Connected to ${serverStatus.model}`
                    : 'Server missing API Key'
              }
              className={`hidden lg:inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                serverStatus.demoMode
                  ? 'border-[#E5C97A] bg-[#FFF0CC] text-[#69460E]'
                  : serverStatus.apiKeyConfigured
                    ? 'border-[#A7D4B8] bg-[#DCF0E4] text-[#134E2F]'
                    : 'border-[#E8A7A7] bg-[#FADDDD] text-[#7A1A1A]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              {serverStatus.demoMode
                ? 'Demo Mode'
                : serverStatus.apiKeyConfigured
                  ? serverStatus.groqConfigured && serverStatus.geminiConfigured
                    ? 'Groq + Gemini Ready'
                    : serverStatus.provider === 'groq'
                      ? 'Groq Ready'
                      : serverStatus.provider === 'gemini'
                        ? 'Gemini Ready'
                        : 'Claude Ready'
                  : 'API Key Needed'}
            </span>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="md:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-[#D9CFC7] bg-[#EFE9E3] text-[#1A1614]"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#D9CFC7] bg-[#F9F8F6] px-4 py-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`block w-full text-left rounded-lg px-3 py-2 text-sm font-semibold ${
                  active
                    ? 'bg-[#EFE9E3] text-[#1A1614] border border-[#D9CFC7]'
                    : 'text-[#5A4F48]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
