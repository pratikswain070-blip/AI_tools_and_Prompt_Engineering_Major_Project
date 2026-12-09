import {
  VALID_AUDIENCES,
  VALID_DETAIL_LEVELS,
  VALID_FORMATS,
  VALID_STRATEGIES,
  VALID_TONES,
} from '../config.js';

/**
 * Strip ASCII control characters (preserving tabs and newlines) and normalize whitespace.
 */
export function cleanText(value, maxLength = 8000) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Create a filesystem-safe slug for exported files in /generated.
 */
export function safeSlug(name) {
  return (
    cleanText(name, 80)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'document'
  );
}

/**
 * Validate and normalize a documentation generation payload.
 * Returns { valid: true, data } or { valid: false, errors: string[] }.
 */
export function validateDocInput(raw = {}) {
  const errors = [];

  const softwareName = cleanText(raw.softwareName, 120);
  if (softwareName.length < 2) {
    errors.push('Software name is required (at least 2 characters).');
  }

  let keyFeatures = [];
  if (Array.isArray(raw.keyFeatures)) {
    keyFeatures = raw.keyFeatures.map((f) => cleanText(String(f), 300)).filter(Boolean);
  } else if (typeof raw.keyFeatures === 'string') {
    keyFeatures = raw.keyFeatures
      .split(/\r?\n|;/)
      .map((f) => cleanText(f, 300))
      .filter(Boolean);
  }
  if (keyFeatures.length === 0) {
    errors.push('At least one key feature is required.');
  }

  const technicalDetails = cleanText(raw.technicalDetails, 12000);
  if (technicalDetails.length < 15) {
    errors.push('Technical details must be at least 15 characters.');
  }

  const targetAudience = VALID_AUDIENCES.includes(raw.targetAudience)
    ? raw.targetAudience
    : 'Both';
  const docFormat = VALID_FORMATS.includes(raw.docFormat) ? raw.docFormat : 'README';
  const detailLevel = VALID_DETAIL_LEVELS.includes(raw.detailLevel)
    ? raw.detailLevel
    : 'Intermediate';
  const tone = VALID_TONES.includes(raw.tone) ? raw.tone : 'Formal';
  const strategy = VALID_STRATEGIES.includes(raw.strategy) ? raw.strategy : 'C';

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      softwareName,
      keyFeatures,
      technicalDetails,
      targetAudience,
      docFormat,
      detailLevel,
      tone,
      strategy,
    },
  };
}
