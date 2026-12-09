import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

const templateCache = new Map();

/**
 * Load a prompt template from /prompts and strip engineering comment lines (//# ...).
 */
export async function loadPromptTemplate(filename) {
  const safeName = path.basename(filename);
  const fullPath = path.join(config.paths.prompts, safeName);

  if (templateCache.has(safeName)) {
    return templateCache.get(safeName);
  }

  const raw = await fs.readFile(fullPath, 'utf8');
  const cleaned = raw
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('//#'))
    .join('\n')
    .trim();

  templateCache.set(safeName, cleaned);
  return cleaned;
}

/**
 * Replace {{placeholder}} tokens in a template with provided string values.
 */
export function renderPrompt(template, variables = {}) {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
    const val = variables[key];
    if (val === undefined || val === null) return '';
    return typeof val === 'string' ? val : JSON.stringify(val, null, 2);
  });
}

export async function buildPrompt(filename, variables = {}) {
  const tpl = await loadPromptTemplate(filename);
  return renderPrompt(tpl, variables);
}

export function clearPromptCache() {
  templateCache.clear();
}
