import PDFDocument from 'pdfkit';
import { safeSlug } from '../middleware/sanitize.js';

const PDF_PALETTE = {
  ink: '#1A1614',
  espresso: '#26201C',
  secondary: '#5A4F48',
  muted: '#7E7269',
  card: '#EFE9E3',
  zebra: '#FAF8F5',
  white: '#FFFFFF',
  border: '#D9CFC7',
  tan: '#C9B59C',
  tanDark: '#A89173',
  greenText: '#134E2F',
  greenBg: '#DCF0E4',
  amberText: '#69460E',
  amberBg: '#FFF0CC',
  redText: '#7A1A1A',
  redBg: '#FADDDD',
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Normalize Unicode symbols/emojis to clean WinAnsi-safe text for PDFKit built-in fonts.
 */
export function sanitizePdfText(str) {
  return String(str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u00B7/g, '|')
    .replace(/\u2192/g, '->')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '')
    .trimEnd();
}

function stripInlineMarkdown(str) {
  return sanitizePdfText(
    String(str || '')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
  );
}

/**
 * Lightweight, safe Markdown-to-HTML converter for self-contained HTML exports.
 */
function markdownToSafeHtml(md) {
  const lines = String(md || '').split(/\r?\n/);
  const out = [];
  let inCode = false;
  let codeLang = '';
  let codeBuf = [];
  let inList = false;

  const flushList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  const inline = (text) =>
    escapeHtml(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith('```')) {
      flushList();
      if (!inCode) {
        inCode = true;
        codeLang = escapeHtml(line.slice(3).trim());
        codeBuf = [];
      } else {
        out.push(`<pre><code class="language-${codeLang}">${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
        inCode = false;
      }
      continue;
    }

    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    // Markdown table support in HTML export
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])
    ) {
      flushList();
      const splitCells = (row) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitCells(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(splitCells(lines[i]));
        i++;
      }
      i--;
      out.push(
        `<table><thead><tr>${headers.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${bodyRows
          .map((r) => `<tr>${headers.map((_, cIdx) => `<td>${inline(r[cIdx] || '')}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      );
      continue;
    }

    if (/^#{1,6}\s/.test(line)) {
      flushList();
      const level = line.match(/^#+/)[0].length;
      const title = line.slice(level).trim();
      const slug = safeSlug(title);
      out.push(`<h${level} id="${slug}">${inline(title)}</h${level}>`);
    } else if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inline(line.replace(/^[-*]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      flushList();
      out.push(`<p>${inline(line)}</p>`);
    } else if (line.startsWith('> ')) {
      flushList();
      out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    } else if (line.trim() === '---') {
      flushList();
      out.push('<hr />');
    } else if (line.trim() === '') {
      flushList();
    } else {
      flushList();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  flushList();
  return out.join('\n');
}

export function buildMarkdownDocument(doc) {
  const assembled = doc.sections?.assembled;
  if (assembled && assembled.trim()) {
    return assembled;
  }
  const name = doc.input?.softwareName || 'Documentation';
  return [
    `# ${name}`,
    '',
    '## Technical Documentation',
    doc.sections?.technical || '',
    '',
    '## User Guide',
    doc.sections?.userGuide || '',
    '',
    '## FAQ',
    doc.sections?.faq || '',
  ].join('\n');
}

export function buildHtmlExport(doc) {
  const name = escapeHtml(doc.input?.softwareName || 'DocForge Export');
  const md = buildMarkdownDocument(doc);
  const bodyHtml = markdownToSafeHtml(md);
  const score = doc.verification?.accuracyScore ?? 'N/A';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${name} — Documentation</title>
  <style>
    body { font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.65; color: #1A1614; max-width: 880px; margin: 40px auto; padding: 0 24px; background: #F9F8F6; }
    header { border-bottom: 2px solid #D9CFC7; padding-bottom: 16px; margin-bottom: 28px; }
    .badge { display: inline-block; background: #EFE9E3; color: #5A4F48; border: 1px solid #D9CFC7; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 700; }
    h1, h2, h3 { color: #1A1614; margin-top: 1.5em; }
    table { width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 14px; background: #FFFFFF; }
    th, td { border: 1px solid #D9CFC7; padding: 8px 12px; text-align: left; }
    th { background: #EFE9E3; font-weight: 700; }
    code { font-family: "JetBrains Mono", ui-monospace, monospace; background: #EFE9E3; border: 1px solid #D9CFC7; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    pre { background: #1A1614; color: #F5F2EE; padding: 16px; border-radius: 10px; overflow-x: auto; }
    pre code { background: transparent; border: none; padding: 0; color: inherit; }
    blockquote { border-left: 4px solid #C9B59C; margin: 16px 0; padding: 8px 16px; background: #EFE9E3; border-radius: 0 8px 8px 0; color: #5A4F48; }
    hr { border: none; border-top: 1px solid #D9CFC7; margin: 28px 0; }
    footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid #D9CFC7; color: #7E7269; font-size: 13px; }
  </style>
</head>
<body>
  <header>
    <span class="badge">DocForge AI · Verification Score: ${escapeHtml(score)}/100</span>
    <h1>${name}</h1>
    <p>Format: ${escapeHtml(doc.input?.docFormat || 'README')} · Audience: ${escapeHtml(doc.input?.targetAudience || 'Both')} · Tone: ${escapeHtml(doc.input?.tone || 'Formal')}</p>
  </header>
  <main>${bodyHtml}</main>
  <footer>Generated by DocForge AI on ${escapeHtml(doc.createdAt || new Date().toISOString())}</footer>
</body>
</html>`;
}

/**
 * Shared structured PDF layout helpers (tables, code boxes, callouts, headers, page footers).
 */
export function createPdfLayout(pdf) {
  const LEFT = 50;
  const WIDTH = 495;
  const pageBottom = () => pdf.page.height - 62;

  const ensureSpace = (needed = 60) => {
    if (pdf.y + needed > pageBottom()) {
      pdf.addPage();
    }
  };

  const drawBanner = (title, subtitle) => {
    const startY = 42;
    const textW = WIDTH - 32;
    const cleanTitle = sanitizePdfText(title);
    const cleanSub = sanitizePdfText(subtitle);
    const titleH = pdf.font('Helvetica-Bold').fontSize(16).heightOfString(cleanTitle, { width: textW });
    const subH = pdf.font('Helvetica').fontSize(9).heightOfString(cleanSub, { width: textW });
    const boxH = Math.max(66, Math.ceil(titleH + subH + 28));

    pdf.rect(LEFT, startY, WIDTH, boxH).fill(PDF_PALETTE.card).stroke(PDF_PALETTE.border);
    pdf.rect(LEFT, startY, 6, boxH).fill(PDF_PALETTE.espresso);
    pdf
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor(PDF_PALETTE.ink)
      .text(cleanTitle, LEFT + 18, startY + 12, { width: textW });
    pdf
      .font('Helvetica')
      .fontSize(9)
      .fillColor(PDF_PALETTE.secondary)
      .text(cleanSub, LEFT + 18, startY + 16 + titleH, { width: textW });
    pdf.y = startY + boxH + 14;
  };

  const drawTable = (headers, rows, colWidths = null) => {
    if (!headers || headers.length === 0) return;
    const cols = headers.length;
    const widths =
      colWidths && colWidths.length === cols
        ? colWidths
        : Array.from({ length: cols }, () => Math.floor(WIDTH / cols));
    // Ensure exact width sum
    const diff = WIDTH - widths.reduce((a, b) => a + b, 0);
    widths[widths.length - 1] += diff;

    const padX = 7;
    const padY = 6;

    const drawRow = (cells, isHeader = false, rowIndex = 0) => {
      const normalized = widths.map((_, idx) => stripInlineMarkdown(cells[idx] ?? ''));
      const heights = normalized.map((txt, idx) =>
        pdf
          .font(isHeader ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8.5)
          .heightOfString(txt || ' ', { width: Math.max(widths[idx] - padX * 2, 20) })
      );
      const rowHeight = Math.max(...heights, 13) + padY * 2;

      if (pdf.y + rowHeight > pageBottom()) {
        pdf.addPage();
        if (!isHeader) {
          drawRow(headers, true, 0);
        }
      }

      const startY = pdf.y;
      let x = LEFT;
      const fill = isHeader
        ? PDF_PALETTE.card
        : rowIndex % 2 === 1
          ? PDF_PALETTE.zebra
          : PDF_PALETTE.white;

      for (let i = 0; i < cols; i++) {
        pdf.rect(x, startY, widths[i], rowHeight).fill(fill).stroke(PDF_PALETTE.border);
        pdf
          .font(isHeader ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8.5)
          .fillColor(isHeader ? PDF_PALETTE.espresso : PDF_PALETTE.ink)
          .text(normalized[i], x + padX, startY + padY, {
            width: Math.max(widths[i] - padX * 2, 20),
          });
        x += widths[i];
      }
      pdf.y = startY + rowHeight;
    };

    drawRow(headers, true, 0);
    rows.forEach((r, idx) => drawRow(r, false, idx));
    pdf.moveDown(0.65);
  };

  const drawCallout = (text, { bg = PDF_PALETTE.card, accent = PDF_PALETTE.tanDark, textColor = PDF_PALETTE.ink } = {}) => {
    const clean = stripInlineMarkdown(text);
    if (!clean) return;
    pdf.font('Helvetica').fontSize(9.2);
    const textH = pdf.heightOfString(clean, { width: WIDTH - 26, lineGap: 2 });
    const boxH = textH + 16;
    ensureSpace(Math.min(boxH + 6, 160));
    const y = pdf.y;
    pdf.rect(LEFT, y, WIDTH, boxH).fill(bg).stroke(PDF_PALETTE.border);
    pdf.rect(LEFT, y, 4, boxH).fill(accent);
    pdf.fillColor(textColor).text(clean, LEFT + 14, y + 8, { width: WIDTH - 26, lineGap: 2 });
    pdf.y = y + boxH + 8;
  };

  const drawCodeBlock = (code, lang = '') => {
    const clean = sanitizePdfText(code);
    const headerH = 18;
    pdf.font('Courier').fontSize(8.2);
    const bodyH = pdf.heightOfString(clean || ' ', { width: WIDTH - 22, lineGap: 1.5 });
    const totalH = headerH + bodyH + 16;

    if (totalH <= pageBottom() - 60) {
      ensureSpace(totalH + 6);
      const y = pdf.y;
      pdf.rect(LEFT, y, WIDTH, headerH).fill(PDF_PALETTE.espresso).stroke(PDF_PALETTE.espresso);
      pdf
        .font('Courier-Bold')
        .fontSize(7.5)
        .fillColor('#E8D5BD')
        .text((lang || 'CODE').toUpperCase(), LEFT + 10, y + 5, { lineBreak: false });

      pdf.rect(LEFT, y + headerH, WIDTH, bodyH + 14).fill(PDF_PALETTE.zebra).stroke(PDF_PALETTE.border);
      pdf
        .font('Courier')
        .fontSize(8.2)
        .fillColor(PDF_PALETTE.ink)
        .text(clean, LEFT + 11, y + headerH + 7, { width: WIDTH - 22, lineGap: 1.5 });
      pdf.y = y + totalH + 8;
    } else {
      ensureSpace(45);
      pdf.font('Courier-Bold').fontSize(7.5).fillColor(PDF_PALETTE.secondary).text(`[${(lang || 'CODE').toUpperCase()}]`, LEFT);
      pdf.font('Courier').fontSize(8.2).fillColor(PDF_PALETTE.ink).text(clean, LEFT + 8, pdf.y, { width: WIDTH - 16, lineGap: 1.5 });
      pdf.moveDown(0.5);
    }
    pdf.font('Helvetica');
  };

  const heading = (level, text) => {
    const clean = stripInlineMarkdown(text);
    if (!clean) return;
    if (level === 1) {
      ensureSpace(48);
      pdf.moveDown(0.55);
      pdf.font('Helvetica-Bold').fontSize(14.5).fillColor(PDF_PALETTE.ink).text(clean, LEFT, pdf.y, { width: WIDTH });
      const ly = pdf.y + 3;
      pdf.moveTo(LEFT, ly).lineTo(LEFT + WIDTH, ly).strokeColor(PDF_PALETTE.tanDark).lineWidth(1.2).stroke();
      pdf.y = ly + 7;
    } else if (level === 2) {
      ensureSpace(38);
      pdf.moveDown(0.45);
      pdf.font('Helvetica-Bold').fontSize(12).fillColor(PDF_PALETTE.espresso).text(clean, LEFT, pdf.y, { width: WIDTH });
      const ly = pdf.y + 2;
      pdf.moveTo(LEFT, ly).lineTo(LEFT + WIDTH, ly).strokeColor(PDF_PALETTE.border).lineWidth(0.7).stroke();
      pdf.y = ly + 6;
    } else {
      ensureSpace(28);
      pdf.moveDown(0.3);
      pdf.font('Helvetica-Bold').fontSize(10.2).fillColor(PDF_PALETTE.secondary).text(clean, LEFT, pdf.y, { width: WIDTH });
      pdf.moveDown(0.15);
    }
  };

  const renderMarkdownToPdf = (md) => {
    const lines = String(md || '').split(/\r?\n/);
    let inCode = false;
    let codeLang = '';
    let codeBuf = [];

    const parseCells = (row) =>
      row
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      if (line.trim().startsWith('```')) {
        if (!inCode) {
          inCode = true;
          codeLang = line.trim().slice(3).trim();
          codeBuf = [];
        } else {
          drawCodeBlock(codeBuf.join('\n'), codeLang);
          inCode = false;
        }
        continue;
      }

      if (inCode) {
        codeBuf.push(line);
        continue;
      }

      // Markdown tables
      if (
        line.trim().startsWith('|') &&
        i + 1 < lines.length &&
        /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])
      ) {
        const headers = parseCells(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          rows.push(parseCells(lines[i]));
          i++;
        }
        i--;
        drawTable(headers, rows);
        continue;
      }

      if (line.startsWith('# ')) {
        heading(1, line.slice(2));
      } else if (line.startsWith('## ')) {
        heading(2, line.slice(3));
      } else if (line.startsWith('### ') || line.startsWith('#### ')) {
        heading(3, line.replace(/^#{3,4}\s+/, ''));
      } else if (line.trim().startsWith('> ')) {
        const quoteLines = [line.trim().slice(2)];
        while (i + 1 < lines.length && lines[i + 1].trim().startsWith('> ')) {
          i++;
          quoteLines.push(lines[i].trim().slice(2));
        }
        drawCallout(quoteLines.join(' '));
      } else if (/^\s*[-*]\s+/.test(line)) {
        const indentMatch = line.match(/^(\s*)/);
        const level = Math.min(Math.floor((indentMatch?.[1]?.length || 0) / 2), 2);
        const text = stripInlineMarkdown(line.replace(/^\s*[-*]\s+/, ''));
        ensureSpace(22);
        const xBullet = LEFT + 8 + level * 14;
        const xText = xBullet + 12;
        pdf.font('Helvetica-Bold').fontSize(9.5).fillColor(PDF_PALETTE.tanDark).text('-', xBullet, pdf.y, { lineBreak: false });
        pdf.font('Helvetica').fontSize(9.5).fillColor(PDF_PALETTE.ink).text(text, xText, pdf.y, {
          width: LEFT + WIDTH - xText,
          lineGap: 2,
        });
        pdf.moveDown(0.18);
      } else if (/^\s*\d+\.\s+/.test(line)) {
        const m = line.match(/^\s*(\d+\.)\s+(.*)$/);
        const marker = m ? m[1] : '1.';
        const text = stripInlineMarkdown(m ? m[2] : line);
        ensureSpace(22);
        const xNum = LEFT + 6;
        const xText = LEFT + 24;
        pdf.font('Helvetica-Bold').fontSize(9.5).fillColor(PDF_PALETTE.espresso).text(marker, xNum, pdf.y, { lineBreak: false });
        pdf.font('Helvetica').fontSize(9.5).fillColor(PDF_PALETTE.ink).text(text, xText, pdf.y, {
          width: LEFT + WIDTH - xText,
          lineGap: 2,
        });
        pdf.moveDown(0.18);
      } else if (line.trim() === '---') {
        ensureSpace(16);
        pdf.moveDown(0.25);
        pdf.moveTo(LEFT, pdf.y).lineTo(LEFT + WIDTH, pdf.y).strokeColor(PDF_PALETTE.border).lineWidth(0.6).stroke();
        pdf.moveDown(0.35);
      } else if (line.trim() === '') {
        pdf.moveDown(0.15);
      } else {
        const clean = stripInlineMarkdown(line);
        ensureSpace(20);
        pdf.font('Helvetica').fontSize(9.6).fillColor(PDF_PALETTE.ink).text(clean, LEFT, pdf.y, {
          width: WIDTH,
          lineGap: 2.2,
        });
        pdf.moveDown(0.22);
      }
    }
  };

  const stampFooters = (docTitle) => {
    const range = pdf.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      pdf.switchToPage(i);
      const prevBottom = pdf.page.margins.bottom;
      pdf.page.margins.bottom = 0;
      const footerY = pdf.page.height - 34;
      pdf.moveTo(LEFT, footerY - 6).lineTo(LEFT + WIDTH, footerY - 6).strokeColor(PDF_PALETTE.border).lineWidth(0.5).stroke();
      pdf
        .font('Helvetica')
        .fontSize(8)
        .fillColor(PDF_PALETTE.muted)
        .text(sanitizePdfText(`DocForge AI | ${docTitle}`), LEFT, footerY, { lineBreak: false });
      pdf
        .font('Helvetica')
        .fontSize(8)
        .fillColor(PDF_PALETTE.muted)
        .text(`Page ${i + 1} of ${range.count}`, LEFT, footerY, {
          width: WIDTH,
          align: 'right',
          lineBreak: false,
        });
      pdf.page.margins.bottom = prevBottom;
    }
  };

  return { ensureSpace, drawBanner, drawTable, drawCallout, drawCodeBlock, heading, renderMarkdownToPdf, stampFooters };
}

export function buildPdfBuffer(doc) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      margin: 50,
      size: 'A4',
      bufferPages: true,
    });
    const chunks = [];
    pdf.on('data', (c) => chunks.push(c));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const layout = createPdfLayout(pdf);
    const name = doc.input?.softwareName || 'DocForge Documentation';
    const score = doc.verification?.accuracyScore;
    const scoreText = typeof score === 'number' ? `${score}/100` : 'N/A';

    layout.drawBanner(
      name,
      `DocForge AI Technical Documentation | Generated ${new Date(doc.createdAt || Date.now()).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })}`
    );

    // Structured Specification & Metadata Table
    layout.drawTable(
      ['Format', 'Target Audience', 'Detail Level', 'Tone'],
      [
        [
          doc.input?.docFormat || 'README',
          doc.input?.targetAudience || 'Both',
          doc.input?.detailLevel || 'Intermediate',
          doc.input?.tone || 'Formal',
        ],
      ],
      [124, 124, 124, 123]
    );

    layout.drawTable(
      ['Prompt Strategy', 'LLM Model', 'Verification Score', 'Audit Status'],
      [
        [
          `Strategy ${doc.input?.strategy || 'C'}`,
          doc.metadata?.model || 'Configured LLM',
          scoreText,
          typeof score === 'number'
            ? score >= 85
              ? 'High Grounding'
              : score >= 65
                ? 'Moderate Review'
                : 'Review Needed'
            : 'Completed',
        ],
      ],
      [110, 155, 110, 120]
    );

    // Verification Scorecard Table (if available)
    if (doc.verification) {
      const v = doc.verification;
      layout.heading(2, 'Verification Scorecard');
      layout.drawTable(
        ['Verified Claims', 'Unclear Claims', 'Unsupported Claims', 'Missing Features'],
        [
          [
            String(v.supportedClaims?.length || 0),
            String(v.unclearClaims?.length || 0),
            String(v.unsupportedClaims?.length || 0),
            String(v.missingFeatures?.length || 0),
          ],
        ],
        [124, 124, 124, 123]
      );
      if (v.summary) {
        layout.drawCallout(`Audit Summary: ${v.summary}`, {
          bg: (v.unsupportedClaims?.length || 0) === 0 ? PDF_PALETTE.greenBg : PDF_PALETTE.amberBg,
          accent: (v.unsupportedClaims?.length || 0) === 0 ? PDF_PALETTE.greenText : PDF_PALETTE.amberText,
          textColor: PDF_PALETTE.ink,
        });
      }
    }

    // Main Documentation Body with full Markdown Table / Code Block / List rendering
    const md = buildMarkdownDocument(doc);
    layout.renderMarkdownToPdf(md);

    layout.stampFooters(name);
    pdf.end();
  });
}
