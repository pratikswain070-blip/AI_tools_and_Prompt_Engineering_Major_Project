import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { callClaude, extractJsonFromText } from './claudeClient.js';
import { buildPrompt } from './promptLoader.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PYTHON_ANALYZER_SCRIPT = path.resolve(__dirname, '../scripts/analyze_code_ast.py');

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.venv',
  'venv',
  '__pycache__',
  'coverage',
  '.idea',
  '.vscode',
  'target',
  'vendor',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.rb',
  '.php',
  '.cs',
  '.sql',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.md',
  '.txt',
  '.env',
  '.example',
  '.sh',
]);

const PRIORITY_FILES = new Set([
  'package.json',
  'requirements.txt',
  'pyproject.toml',
  'go.mod',
  'cargo.toml',
  'pom.xml',
  'readme.md',
  '.env.example',
  'dockerfile',
  'docker-compose.yml',
]);

const MAX_ENTRIES = 500;
const MAX_FILES_TO_READ = 45;
const MAX_CHARS_PER_FILE = 4000;
const MAX_TOTAL_CHARS = 32000;

function isIgnoredPath(entryPath) {
  const normalized = entryPath.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.some((p) => IGNORED_DIRS.has(p) || (p.startsWith('.') && p !== '.env.example'))) {
    return true;
  }
  const base = path.basename(normalized).toLowerCase();
  if (base === 'package-lock.json' || base === 'yarn.lock' || base === 'pnpm-lock.yaml' || base.endsWith('.min.js')) {
    return true;
  }
  const ext = path.extname(base);
  if (!ext && !PRIORITY_FILES.has(base)) return true;
  if (ext && !ALLOWED_EXTENSIONS.has(ext) && !PRIORITY_FILES.has(base)) return true;
  return false;
}

function priorityScore(entryPath) {
  const base = path.basename(entryPath).toLowerCase();
  if (PRIORITY_FILES.has(base)) return 0;
  if (entryPath.toLowerCase().includes('route') || entryPath.toLowerCase().includes('api')) return 1;
  if (entryPath.toLowerCase().includes('index') || entryPath.toLowerCase().includes('app') || entryPath.toLowerCase().includes('main')) return 2;
  return 3;
}

/**
 * Use Python's built-in ast + zipfile modules for fast local code parsing.
 * Falls back to JSZip if python3 is unavailable.
 */
function inspectZipWithPython(buffer) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [PYTHON_ANALYZER_SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Python AST analyzer timed out.'));
    }, 5000);

    child.stdout.on('data', (d) => stdout.push(d));
    child.stderr.on('data', (d) => stderr.push(d));
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const outStr = Buffer.concat(stdout).toString('utf8').trim();
      if (code !== 0) {
        try {
          const errJson = JSON.parse(outStr);
          return reject(new Error(errJson.error || 'Python AST analyzer failed.'));
        } catch {
          return reject(new Error(Buffer.concat(stderr).toString('utf8') || 'Python AST analyzer failed.'));
        }
      }
      try {
        return resolve(JSON.parse(outStr));
      } catch (e) {
        return reject(e);
      }
    });

    child.stdin.end(buffer);
  });
}

async function inspectZipWithJs(buffer) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('Invalid or corrupted ZIP archive.');
  }

  const allEntries = Object.values(zip.files).filter((f) => !f.dir).slice(0, MAX_ENTRIES);
  if (allEntries.length === 0) {
    throw new Error('ZIP archive contains no files.');
  }

  const candidateEntries = allEntries
    .filter((f) => !isIgnoredPath(f.name))
    .sort((a, b) => priorityScore(a.name) - priorityScore(b.name) || a.name.length - b.name.length)
    .slice(0, MAX_FILES_TO_READ);

  if (candidateEntries.length === 0) {
    throw new Error('No readable source code or manifest files found inside the ZIP archive.');
  }

  const excerpts = [];
  const fileList = [];
  const detectedDeps = new Set();
  const detectedRoutes = new Set();
  const detectedEnvVars = new Set();
  let pkgName = '';
  let totalChars = 0;

  for (const entry of candidateEntries) {
    if (totalChars >= MAX_TOTAL_CHARS) break;
    const raw = await entry.async('string');
    if (raw.includes('\u0000')) continue;

    const trimmed = raw.slice(0, MAX_CHARS_PER_FILE);
    totalChars += trimmed.length;
    fileList.push(entry.name);

    const base = path.basename(entry.name).toLowerCase();
    if (base === 'package.json') {
      try {
        const pkg = JSON.parse(raw);
        if (pkg.name && !pkgName) pkgName = String(pkg.name);
        Object.keys(pkg.dependencies || {}).forEach((d) => detectedDeps.add(d));
        Object.keys(pkg.devDependencies || {}).forEach((d) => detectedDeps.add(d));
      } catch {
        // ignore
      }
    }

    const routeRegex = /(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
    let m;
    while ((m = routeRegex.exec(trimmed)) !== null) {
      detectedRoutes.add(`${m[1].toUpperCase()} ${m[2]}`);
    }
    const pyRouteRegex = /@(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/gi;
    while ((m = pyRouteRegex.exec(trimmed)) !== null) {
      detectedRoutes.add(`${m[1].toUpperCase()} ${m[2]}`);
    }
    const envRegex = /(?:process\.env\.|os\.getenv\(\s*['"]|os\.environ\[['"])([A-Z][A-Z0-9_]{2,})/g;
    while ((m = envRegex.exec(trimmed)) !== null) {
      detectedEnvVars.add(m[1]);
    }

    excerpts.push(`=== FILE: ${entry.name} ===\n${trimmed}`);
  }

  return {
    pkgName,
    totalEntries: allEntries.length,
    fileList,
    detectedDeps: [...detectedDeps],
    detectedRoutes: [...detectedRoutes],
    detectedEnvVars: [...detectedEnvVars],
    excerpts,
  };
}

/**
 * Inspect an uploaded .zip archive using Python AST + JSZip fallback and extract grounded software details.
 */
export async function analyzeCodeZip(buffer, archiveName = 'codebase.zip') {
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded ZIP file is empty.');
  }

  let scan;
  try {
    scan = await inspectZipWithPython(buffer);
  } catch (pyErr) {
    // Propagate explicit archive validation errors directly, otherwise fallback to JSZip
    if (
      pyErr.message?.includes('Invalid or corrupted ZIP') ||
      pyErr.message?.includes('contains no files') ||
      pyErr.message?.includes('No readable source code')
    ) {
      throw pyErr;
    }
    scan = await inspectZipWithJs(buffer);
  }

  const fallbackName =
    scan.pkgName ||
    path
      .basename(archiveName, path.extname(archiveName))
      .replace(/[-_]+/g, ' ')
      .trim() ||
    'Uploaded Project';

  const deterministic = {
    softwareName: fallbackName,
    fileList: scan.fileList,
    detectedDeps: scan.detectedDeps,
    detectedRoutes: scan.detectedRoutes,
    detectedEnvVars: scan.detectedEnvVars,
  };

  const prompt = await buildPrompt('step0-zip-analyze.txt', {
    archiveName,
    filesCount: String(scan.fileList.length),
    fileList: scan.fileList.join('\n'),
    detectedStack: deterministic.detectedDeps.join(', ') || 'None explicitly listed in manifests',
    detectedRoutes: deterministic.detectedRoutes.join(', ') || 'None detected via route decorators',
    detectedEnvVars: deterministic.detectedEnvVars.join(', ') || 'None detected',
    codeExcerpts: scan.excerpts.join('\n\n'),
  });

  const res = await callClaude({
    prompt,
    temperature: 0.1,
    maxTokens: 1400,
    jsonMode: true,
    stepHint: 'zipAnalyze',
    contextPayload: { deterministic },
  });

  const parsed = extractJsonFromText(res.text);

  return {
    softwareName: String(parsed.softwareName || fallbackName).trim(),
    keyFeatures:
      Array.isArray(parsed.keyFeatures) && parsed.keyFeatures.length > 0
        ? parsed.keyFeatures.map((f) => String(f).trim()).filter(Boolean)
        : [`Implemented in ${scan.fileList.length} source files`],
    technicalDetails: String(parsed.technicalDetails || '').trim(),
    filesAnalyzed: scan.fileList.length,
    totalFilesInZip: scan.totalEntries,
    detectedStack: deterministic.detectedDeps.slice(0, 12),
    model: res.model,
    isDemo: res.isDemo,
  };
}
