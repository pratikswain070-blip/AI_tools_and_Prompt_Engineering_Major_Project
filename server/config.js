import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env from project root first, then server/.env as fallback
dotenv.config({ path: path.join(ROOT_DIR, '.env') });
dotenv.config({ path: path.join(__dirname, '.env') });

export const config = {
  port: Number(process.env.PORT) || 3001,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  llmProvider: (process.env.LLM_PROVIDER || 'auto').trim().toLowerCase(),
  verifyProvider: (process.env.VERIFY_PROVIDER || 'auto').trim().toLowerCase(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
  groqModel: (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim(),
  anthropicApiKey: (process.env.ANTHROPIC_API_KEY || '').trim(),
  anthropicModel: (process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-latest').trim(),
  demoMode: process.env.DOCFORGE_DEMO_MODE === 'true',
  googleSheetWebhookUrl: (process.env.GOOGLE_SHEET_WEBHOOK_URL || '').trim(),
  googleSheetSecret: (process.env.GOOGLE_SHEET_SECRET || '').trim(),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000,
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 120,
  paths: {
    root: ROOT_DIR,
    prompts: path.join(ROOT_DIR, 'prompts'),
    generated: path.join(ROOT_DIR, 'generated'),
    dataDir: path.join(__dirname, 'data'),
    dbFile: path.join(__dirname, 'data', 'documents.json'),
    excelDbFile: process.env.EXCEL_DB_PATH
      ? path.resolve(ROOT_DIR, process.env.EXCEL_DB_PATH)
      : path.join(__dirname, 'data', 'docforge_database.xlsx'),
    clientDist: path.join(ROOT_DIR, 'client', 'dist'),
  },
};

export function resolveProvider(preferred = null) {
  if (preferred === 'gemini' || preferred === 'groq' || preferred === 'anthropic') {
    return preferred;
  }
  if (config.llmProvider === 'gemini') return 'gemini';
  if (config.llmProvider === 'groq') return 'groq';
  if (config.llmProvider === 'anthropic') return 'anthropic';
  // Prefer Groq in auto mode for significantly lower latency, with Gemini fallback
  if (config.groqApiKey) return 'groq';
  if (config.geminiApiKey) return 'gemini';
  if (config.anthropicApiKey) return 'anthropic';
  return 'gemini';
}

/**
 * Use an independent provider for Step 5 verification when both Groq and Gemini keys are configured.
 */
export function resolveVerifierProvider() {
  if (config.verifyProvider === 'gemini' || config.verifyProvider === 'groq' || config.verifyProvider === 'anthropic') {
    return config.verifyProvider;
  }
  const primary = resolveProvider();
  if (primary === 'groq' && config.geminiApiKey) return 'gemini';
  if (primary !== 'groq' && config.groqApiKey) return 'groq';
  return primary;
}

export const VALID_AUDIENCES = ['Developers', 'End Users', 'Both'];
export const VALID_FORMATS = [
  'README',
  'User Guide',
  'API Reference',
  'Technical Design Doc',
  'FAQ Page',
];
export const VALID_DETAIL_LEVELS = ['Beginner', 'Intermediate', 'Expert'];
export const VALID_TONES = ['Formal', 'Friendly', 'Concise'];
export const VALID_STRATEGIES = ['A', 'B', 'C'];
