import Anthropic from '@anthropic-ai/sdk';
import { config, resolveProvider } from '../config.js';

let anthropicInstance = null;

function getAnthropicClient() {
  if (!config.anthropicApiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY is not configured on the server. Add it to .env or configure GEMINI_API_KEY.'
    );
  }
  if (!anthropicInstance) {
    anthropicInstance = new Anthropic({ apiKey: config.anthropicApiKey });
  }
  return anthropicInstance;
}

/**
 * Walk a JSON-like string and escape any raw control characters inside string literals
 * (e.g., unescaped newlines, carriage returns, tabs) and strip trailing commas.
 */
function sanitizeJsonString(input) {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const code = input.charCodeAt(i);

    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inString = false;
        continue;
      }
      // Escape raw control characters inside JSON string literals
      if (code < 0x20) {
        if (ch === '\n') out += '\\n';
        else if (ch === '\r') out += '\\r';
        else if (ch === '\t') out += '\\t';
        else out += `\\u${code.toString(16).padStart(4, '0')}`;
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') {
        inString = true;
        out += ch;
      } else if (code < 0x20 && ch !== '\n' && ch !== '\r' && ch !== '\t') {
        continue;
      } else {
        out += ch;
      }
    }
  }

  // Remove trailing commas before closing } or ]
  return out.replace(/,\s*([}\]])/g, '$1');
}

/**
 * Attempt to close unclosed strings/arrays/objects when a model response is truncated mid-JSON.
 */
function repairTruncatedJson(input) {
  let out = input.trim();
  let inString = false;
  let escaped = false;
  const stack = [];

  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
    } else {
      if (ch === '"') inString = true;
      else if (ch === '{') stack.push('}');
      else if (ch === '[') stack.push(']');
      else if (ch === '}' || ch === ']') stack.pop();
    }
  }

  if (inString) out += '"';
  out = out.replace(/,\s*$/, '');
  while (stack.length > 0) {
    out += stack.pop();
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

/**
 * Safely parse JSON returned by an LLM (handles markdown fences, surrounding prose,
 * unescaped control characters inside multi-line JSON string values, and minor truncations).
 */
export function extractJsonFromText(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let candidate = fenced ? fenced[1].trim() : trimmed;

  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start !== -1) {
    candidate = end > start ? candidate.slice(start, end + 1) : candidate.slice(start);
  }

  try {
    return JSON.parse(candidate);
  } catch {
    const sanitized = sanitizeJsonString(candidate);
    try {
      return JSON.parse(sanitized);
    } catch {
      try {
        return JSON.parse(repairTruncatedJson(sanitized));
      } catch (err) {
        throw new Error(`Failed to parse structured JSON from model response: ${err.message}`);
      }
    }
  }
}

function isRetryableError(status, message = '') {
  const lower = message.toLowerCase();
  return (
    status === 404 ||
    status === 429 ||
    status === 503 ||
    status === 500 ||
    lower.includes('model_not_found') ||
    lower.includes('does not exist') ||
    lower.includes('high demand') ||
    lower.includes('rate limit') ||
    lower.includes('temporarily unavailable')
  );
}

async function callGroq({
  prompt,
  system,
  maxTokens,
  temperature,
  jsonMode = false,
  startedAt,
}) {
  if (!config.groqApiKey) {
    throw new Error(
      'GROQ_API_KEY is not configured on the server. Add it to your .env file.'
    );
  }

  const primaryModel = config.groqModel || 'openai/gpt-oss-120b';
  const candidates = [
    ...new Set([primaryModel, 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b']),
  ];
  let lastError = 'Groq API request failed.';

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const body = {
      model,
      temperature,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    };
    if (jsonMode) {
      body.response_format = { type: 'json_object' };
    }

    let response;
    try {
      response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.groqApiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      lastError = err.message || 'Groq API request timed out.';
      if (i < candidates.length - 1) continue;
      throw new Error(lastError);
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg = data?.error?.message || `Groq API failed with status ${response.status}`;
      lastError = msg;
      if (isRetryableError(response.status, msg) && i < candidates.length - 1) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      throw new Error(msg);
    }

    const text = String(data?.choices?.[0]?.message?.content || '').trim();
    if (!text) {
      lastError = `Groq (${model}) returned an empty response.`;
      if (i < candidates.length - 1) continue;
      throw new Error(lastError);
    }

    return {
      text,
      model: `groq/${model}`,
      usage: {
        input_tokens: data?.usage?.prompt_tokens || 0,
        output_tokens: data?.usage?.completion_tokens || 0,
      },
      durationMs: Date.now() - startedAt,
      isDemo: false,
    };
  }

  throw new Error(lastError);
}

let stickyGeminiModel = null;
let stickyGeminiUntil = 0;

async function callGemini({
  prompt,
  system,
  maxTokens,
  temperature,
  jsonMode = false,
  startedAt,
}) {
  if (!config.geminiApiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it to your .env file (or set DOCFORGE_DEMO_MODE=true for offline evaluation).'
    );
  }

  const primaryModel = config.geminiModel || 'gemini-3.5-flash-lite';
  const preferred =
    stickyGeminiModel && Date.now() < stickyGeminiUntil ? stickyGeminiModel : primaryModel;
  const candidates = [
    ...new Set([
      preferred,
      primaryModel,
      'gemini-3.5-flash',
      'gemini-3.8-flash',
      'gemini-flash-latest',
      'gemini-flash-lite-latest',
    ]),
  ];

  let lastError = 'Gemini API request failed.';

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

    const generationConfig = {
      temperature,
      maxOutputTokens: maxTokens,
    };
    if (jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }

    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: system }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: prompt }],
            },
          ],
          generationConfig,
        }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      lastError = err.message || `Gemini (${model}) request timed out.`;
      if (i < candidates.length - 1) continue;
      throw new Error(lastError);
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg = data?.error?.message || `Gemini API failed with status ${response.status}`;
      lastError = msg;
      if (isRetryableError(response.status, msg) && i < candidates.length - 1) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      throw new Error(msg);
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('\n')
      .trim();

    if (!text) {
      lastError = `Gemini (${model}) returned an empty response.`;
      if (i < candidates.length - 1) continue;
      throw new Error(lastError);
    }

    // Remember the healthy model for 2 minutes so batch steps don't re-hit overloaded models
    stickyGeminiModel = model;
    stickyGeminiUntil = Date.now() + 120_000;

    return {
      text,
      model,
      usage: {
        input_tokens: data?.usageMetadata?.promptTokenCount || 0,
        output_tokens: data?.usageMetadata?.candidatesTokenCount || 0,
      },
      durationMs: Date.now() - startedAt,
      isDemo: false,
    };
  }

  throw new Error(lastError);
}

/**
 * Execute a single prompt against the configured LLM provider
 * (Google Gemini, Groq Cloud, Anthropic Claude, or Demo Mode) with cross-provider fallback.
 */
export async function callClaude({
  prompt,
  system = 'You are DocForge AI, a precise technical documentation assistant.',
  maxTokens = 2400,
  temperature = 0.2,
  jsonMode = false,
  preferredProvider = null,
  stepHint = 'generic',
  contextPayload = null,
}) {
  const startedAt = Date.now();
  const provider = resolveProvider(preferredProvider);

  if (config.demoMode) {
    await new Promise((r) => setTimeout(r, 220));
    const activeModel =
      provider === 'anthropic'
        ? config.anthropicModel
        : provider === 'groq'
          ? `groq/${config.groqModel}`
          : config.geminiModel;
    const text = buildDemoResponse(stepHint, prompt, contextPayload);
    return {
      text,
      model: `${activeModel} (demo-mode)`,
      usage: { input_tokens: Math.ceil(prompt.length / 4), output_tokens: Math.ceil(text.length / 4) },
      durationMs: Date.now() - startedAt,
      isDemo: true,
    };
  }

  if (provider === 'gemini') {
    try {
      return await callGemini({ prompt, system, maxTokens, temperature, jsonMode, startedAt });
    } catch (err) {
      if (config.groqApiKey) {
        return callGroq({ prompt, system, maxTokens, temperature, jsonMode, startedAt });
      }
      throw err;
    }
  }

  if (provider === 'groq') {
    try {
      return await callGroq({ prompt, system, maxTokens, temperature, jsonMode, startedAt });
    } catch (err) {
      if (config.geminiApiKey) {
        return callGemini({ prompt, system, maxTokens, temperature, jsonMode, startedAt });
      }
      throw err;
    }
  }

  const client = getAnthropicClient();
  const response = await client.messages.create({
    model: config.anthropicModel,
    max_tokens: maxTokens,
    temperature,
    system,
    messages: [{ role: 'user', content: prompt }],
  });

  const text = (response.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
    .trim();

  return {
    text,
    model: response.model || config.anthropicModel,
    usage: response.usage || { input_tokens: 0, output_tokens: 0 },
    durationMs: Date.now() - startedAt,
    isDemo: false,
  };
}

/**
 * Deterministic, input-grounded synthesizer used ONLY when DOCFORGE_DEMO_MODE=true.
 */
function buildDemoResponse(stepHint, prompt, ctx) {
  if (stepHint === 'zipAnalyze') {
    const det = ctx?.deterministic || {};
    const deps = det.detectedDeps?.length ? det.detectedDeps.join(', ') : 'standard runtime modules';
    const routes = det.detectedRoutes?.length ? `Endpoints: ${det.detectedRoutes.join(', ')}.` : '';
    const envs = det.detectedEnvVars?.length ? `Environment variables: ${det.detectedEnvVars.join(', ')}.` : '';
    return JSON.stringify(
      {
        softwareName: det.softwareName || 'Uploaded Project',
        keyFeatures: [
          `Implements core application logic across ${(det.fileList || []).length} source files`,
          det.detectedRoutes?.length
            ? `Exposes HTTP API endpoints (${det.detectedRoutes.slice(0, 3).join(', ')})`
            : 'Provides modular service and configuration utilities',
          det.detectedDeps?.length
            ? `Integrates ${det.detectedDeps.slice(0, 4).join(', ')}`
            : 'Uses lightweight zero-bloat dependencies',
        ],
        technicalDetails: `Built using ${deps}. Analyzed ${(det.fileList || []).length} source files (${(det.fileList || []).slice(0, 5).join(', ')}). ${routes} ${envs}`.trim(),
      },
      null,
      2
    );
  }

  const input = ctx?.input || {};
  const sot = ctx?.sourceOfTruth || null;
  const name = input.softwareName || sot?.softwareName || 'Software System';
  const features = Array.isArray(input.keyFeatures)
    ? input.keyFeatures
    : (sot?.features || []).map((f) => f.name);
  const details = input.technicalDetails || '';

  if (stepHint === 'step1') {
    const endpoints = details.match(/(?:GET|POST|PUT|PATCH|DELETE)\s+\/[A-Za-z0-9_/:.-]+/g) || [];
    const envVars = details.match(/\b[A-Z][A-Z0-9_]{3,}\b/g) || [];
    const stackMatches =
      details.match(
        /\b(Node\.js|React|Python|FastAPI|Express(?:\.js)?|Go|Rust|Axum|Java|Spring Boot|PostgreSQL|Redis|SQLite|TimescaleDB|Kafka|MQTT|Twilio|Prometheus|OAuth2|Docker)\b/gi
      ) || [];
    return JSON.stringify(
      {
        softwareName: name,
        summary: `${name} provides ${features.slice(0, 2).join(' and ') || 'core software automation'} based on the submitted technical specification.`,
        features: features.map((f, idx) => ({
          id: `F${idx + 1}`,
          name: f.slice(0, 80),
          description: f,
        })),
        techStack: [...new Set(stackMatches)],
        architecture: [
          details.split('.')[0]?.trim() || 'Service-oriented application architecture',
        ].filter(Boolean),
        endpointsOrCommands: [...new Set(endpoints)],
        requirements: envVars.length ? [`Environment variables: ${[...new Set(envVars)].join(', ')}`] : ['Standard runtime dependencies from specification'],
        configuration: [...new Set(envVars)],
        unknownsOrGaps: [
          endpoints.length === 0 ? 'Exact API endpoints or CLI flags were not explicitly enumerated' : 'Production scaling and SLA limits not specified',
        ],
      },
      null,
      2
    );
  }

  if (stepHint === 'step2') {
    const stackList = (sot?.techStack || []).map((s) => `- **${s}**`).join('\n') || '- Core runtime per project specification';
    const endpointLines = (sot?.endpointsOrCommands || []).length
      ? sot.endpointsOrCommands.map((e) => `| \`${e.split(' ')[0]}\` | \`${e.split(' ').slice(1).join(' ') || '/'}\` | Grounded from input specification |`).join('\n')
      : '| `N/A` | `<ENDPOINT_OR_COMMAND>` | Refer to service entry point |';
    const envBlock = (sot?.configuration || []).map((v) => `${v}=<VALUE>`).join('\n') || 'APP_ENV=production';
    return `## Technical Architecture & Overview\n\n**${name}** is engineered for **${input.targetAudience || 'Both'}** at a **${input.detailLevel || 'Intermediate'}** depth (${input.tone || 'Formal'} tone).\n\n${sot?.summary || ''}\n\n### Technology Stack\n${stackList}\n\n### Core Endpoints & Interfaces\n| Method / Interface | Path / Target | Notes |\n| :--- | :--- | :--- |\n${endpointLines}\n\n### Configuration & Environment\n\`\`\`bash\n# Required configuration keys\n${envBlock}\n\`\`\`\n\n### Grounded Feature Mapping\n${(sot?.features || []).map((f) => `- **${f.id} — ${f.name}**: ${f.description}`).join('\n')}`;
  }

  if (stepHint === 'step3') {
    return `## Getting Started with ${name}\n\nWelcome to **${name}**! This guide explains how to use every feature in plain language.\n\n### Step 1: Initial Setup\n1. Ensure your administrator or setup tool provides the required configuration values (${(sot?.configuration || ['system credentials']).join(', ')}).\n2. Launch **${name}** and verify the system status is healthy.\n\n### Step 2: Using Key Features\n${(sot?.features || []).map((f, i) => `${i + 1}. **${f.name}**: ${f.description}.`).join('\n')}\n\n### Step 3: Troubleshooting\n- If an action fails, confirm required environment variables are set and retry the operation.`;
  }

  if (stepHint === 'step4') {
    const baseFaqs = (sot?.features || []).slice(0, 4).map((f, i) => `### Q${i + 1}. How does ${f.name.toLowerCase()} work in ${name}?\n${f.description}.`);
    const extraFaqs = [
      `### Q${baseFaqs.length + 1}. What technologies power ${name}?\n${name} uses ${(sot?.techStack || ['modern web/backend components']).join(', ')}.`,
      `### Q${baseFaqs.length + 2}. What configuration is required before starting?\nProvide ${(sot?.configuration || ['the required environment variables']).join(', ')} in your runtime environment.`,
      `### Q${baseFaqs.length + 3}. Who is ${name} designed for?\nThis documentation targets ${input.targetAudience || 'both developers and end users'}.`,
    ];
    return [...baseFaqs, ...extraFaqs].slice(0, 8).join('\n\n');
  }

  if (stepHint === 'step5') {
    const supportedClaims = (sot?.features || []).map((f) => ({
      claim: f.name,
      sourceRef: f.id,
      section: 'Technical',
    }));
    if ((sot?.techStack || []).length > 0) {
      supportedClaims.push({
        claim: `Uses ${sot.techStack.join(', ')}`,
        sourceRef: 'techStack',
        section: 'Technical',
      });
    }
    return JSON.stringify(
      {
        accuracyScore: 95,
        summary: `All ${sot?.features?.length || 0} core features and primary technical components trace directly to the Source of Truth JSON. One minor phrasing expansion was flagged for review.`,
        supportedClaims,
        unclearClaims: [
          {
            claim: 'Verify system status is healthy during onboarding',
            reason: 'Health check workflow is inferred general guidance rather than an explicit endpoint unless /health is specified',
            section: 'UserGuide',
          },
        ],
        unsupportedClaims: [],
        missingFeatures: [],
      },
      null,
      2
    );
  }

  if (stepHint === 'step6') {
    const sections = ctx?.sections || {};
    return `# ${name} — ${input.docFormat || 'README'}\n\n> **Audience:** ${input.targetAudience || 'Both'} · **Detail Level:** ${input.detailLevel || 'Intermediate'} · **Tone:** ${input.tone || 'Formal'} · **Verification Score:** ${ctx?.accuracyScore ?? 95}/100\n\n## Table of Contents\n- [Technical Documentation](#technical-documentation)\n- [User Guide](#user-guide)\n- [Frequently Asked Questions](#frequently-asked-questions)\n\n---\n\n## Technical Documentation\n${sections.technical || ''}\n\n---\n\n## User Guide\n${sections.userGuide || ''}\n\n---\n\n## Frequently Asked Questions\n${sections.faq || ''}`;
  }

  if (stepHint === 'strategyA') {
    return `# ${name}\n\n${name} is a software application with the following features: ${features.join('; ')}.\n\n## Overview\n${details}\n\n## Usage\nInstall the dependencies and run the application using the configured environment variables.\n\n## FAQ\n- **How do I configure ${name}?** Set the required environment keys and start the service.`;
  }

  if (stepHint === 'strategyB') {
    return `# ${name} (${input.docFormat || 'README'})\n\n## Overview\nStructured documentation for **${name}** tailored for **${input.targetAudience || 'Both'}** (${input.detailLevel || 'Intermediate'}).\n\n## Key Features\n${features.map((f) => `- ${f}`).join('\n')}\n\n## Technical Architecture\n${details}\n\n## User Instructions\n1. Configure required environment parameters (\`<CONFIG_KEY>\`).\n2. Start the application and access the documented workflow.\n\n## FAQ\n### Q1. What are the core capabilities?\n${features.slice(0, 2).join(' and ')}.`;
  }

  if (stepHint === 'strategyC') {
    return `# ${name} — ${input.docFormat || 'README'}\n\n## Table of Contents\n- [Overview & Architecture](#overview--architecture)\n- [Features Matrix](#features-matrix)\n- [Technical Reference](#technical-reference)\n- [Step-by-Step User Guide](#step-by-step-user-guide)\n- [FAQ](#faq)\n\n## Overview & Architecture\n${details}\n\n## Features Matrix\n${features.map((f, i) => `- **F${i + 1}**: ${f}`).join('\n')}\n\n## Technical Reference\n| Component | Grounded Detail |\n| :--- | :--- |\n| Target Audience | ${input.targetAudience || 'Both'} |\n| Detail Level | ${input.detailLevel || 'Intermediate'} |\n\n## Step-by-Step User Guide\n${features.map((f, i) => `${i + 1}. **${f}**: Follow the guided workflow in ${name}.`).join('\n')}\n\n## FAQ\n### Q1. How does ${name} prevent misconfiguration?\nBy validating required configuration keys from the environment before running core workflows.`;
  }

  if (stepHint === 'compareJudge') {
    return JSON.stringify(
      {
        scores: {
          A: { clarity: 68, accuracy: 82, completeness: 64, audienceFit: 65, notes: 'Zero-shot baseline covers raw facts briefly but lacks structured navigation and depth calibration.' },
          B: { clarity: 85, accuracy: 91, completeness: 84, audienceFit: 84, notes: 'Structured RCTFC prompting introduces clean sections, placeholders, and clear audience framing.' },
          C: { clarity: 94, accuracy: 96, completeness: 95, audienceFit: 93, notes: 'Few-shot exemplars and CoT entity verification produce complete, TOC-indexed, audit-grade docs.' },
        },
        winner: 'C',
        summary: 'Strategy C (Structured + Few-Shot + CoT Checklist) achieved the highest combined accuracy and completeness by mapping every input feature and enforcing placeholder discipline.',
      },
      null,
      2
    );
  }

  return `Generated documentation for ${name}.`;
}
