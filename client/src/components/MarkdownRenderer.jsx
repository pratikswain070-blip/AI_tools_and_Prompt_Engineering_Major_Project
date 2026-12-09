import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js';
import { Check, Copy } from 'lucide-react';

function CodeBlock({ inline, className, children, ...props }) {
  const [copied, setCopied] = useState(false);
  const rawCode = String(children || '').replace(/\n$/, '');
  const match = /language-(\w+)/.exec(className || '');
  const lang = match ? match[1] : '';

  if (inline) {
    return (
      <code
        className="rounded bg-[#EFE9E3] border border-[#D9CFC7] px-1.5 py-0.5 text-[0.85em] font-mono text-[#1A1614]"
        {...props}
      >
        {children}
      </code>
    );
  }

  let highlighted = rawCode;
  try {
    highlighted = lang && hljs.getLanguage(lang)
      ? hljs.highlight(rawCode, { language: lang }).value
      : hljs.highlightAuto(rawCode).value;
  } catch {
    highlighted = rawCode;
  }

  const copyCode = async () => {
    await navigator.clipboard.writeText(rawCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-4 overflow-hidden rounded-lg border border-[#3A312B] bg-[#1A1614] text-[#F5F2EE]">
      <div className="flex items-center justify-between border-b border-[#3A312B] bg-[#26201C] px-3.5 py-2 text-xs text-[#C9B59C]">
        <span className="font-mono uppercase tracking-wider">{lang || 'code'}</span>
        <button
          type="button"
          onClick={copyCode}
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs hover:bg-white/10 hover:text-white transition-colors"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[#A7D4B8]" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-xs sm:text-sm leading-relaxed">
        <code
          className="hljs font-mono"
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      </pre>
    </div>
  );
}

export default function MarkdownRenderer({ content }) {
  return (
    <div className="prose-doc space-y-4 text-sm sm:text-[15px] leading-relaxed text-[#5A4F48]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-2xl font-extrabold tracking-tight text-[#1A1614] pt-2 pb-2 border-b border-[#D9CFC7]">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-xl font-bold tracking-tight text-[#1A1614] pt-4">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-base font-bold text-[#1A1614] pt-2">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-1.5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1.5">{children}</ol>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-[#C9B59C] bg-[#FAF8F5] px-4 py-2.5 rounded-r-lg text-[#5A4F48] border-y border-r border-[#E8E0D8]">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-4 overflow-x-auto rounded-lg border border-[#D9CFC7]">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-[#EFE9E3] text-[#1A1614]">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 font-bold border-b border-[#D9CFC7]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3.5 py-2.5 border-b border-[#E8E0D8]">
              {children}
            </td>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              className="text-[#5A4F48] font-semibold hover:text-[#1A1614] underline decoration-[#C9B59C] underline-offset-2"
            >
              {children}
            </a>
          ),
          code: CodeBlock,
        }}
      >
        {content || ''}
      </ReactMarkdown>
    </div>
  );
}
