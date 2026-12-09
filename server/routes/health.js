import path from 'node:path';
import { Router } from 'express';
import { config, resolveProvider, resolveVerifierProvider } from '../config.js';
import { isGoogleSheetConfigured } from '../services/googleSheets.js';

const router = Router();

function modelForProvider(provider) {
  if (provider === 'groq') return config.groqModel;
  if (provider === 'anthropic') return config.anthropicModel;
  return config.geminiModel;
}

function isKeySet(provider) {
  if (provider === 'groq') return Boolean(config.groqApiKey);
  if (provider === 'anthropic') return Boolean(config.anthropicApiKey);
  return Boolean(config.geminiApiKey);
}

router.get('/', (_req, res) => {
  const provider = resolveProvider();
  const verifyProvider = resolveVerifierProvider();
  const model = modelForProvider(provider);
  const apiKeyConfigured = isKeySet(provider);

  res.json({
    status: 'ok',
    service: 'DocForge AI Server',
    provider,
    model,
    verifyProvider,
    groqConfigured: Boolean(config.groqApiKey),
    geminiConfigured: Boolean(config.geminiApiKey),
    database: 'Excel (.xlsx)',
    excelDbPath: path.relative(config.paths.root, config.paths.excelDbFile),
    googleSheetConfigured: isGoogleSheetConfigured(),
    demoMode: config.demoMode,
    apiKeyConfigured,
  });
});

export default router;
