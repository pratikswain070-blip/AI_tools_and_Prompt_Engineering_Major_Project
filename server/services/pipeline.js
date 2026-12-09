import { resolveVerifierProvider } from '../config.js';
import { callClaude, extractJsonFromText } from './claudeClient.js';
import { buildPrompt } from './promptLoader.js';
import { saveDocument, updateDocument, getDocumentById } from './storage.js';

export const PIPELINE_STEPS = [
  { step: 1, key: 'analysis', label: 'Input Analysis' },
  { step: 2, key: 'technical', label: 'Technical Explanation' },
  { step: 3, key: 'userGuide', label: 'User Instructions' },
  { step: 4, key: 'faq', label: 'FAQ Generation' },
  { step: 5, key: 'verification', label: 'Verification Audit' },
  { step: 6, key: 'assembly', label: 'Final Assembly' },
];

const STRATEGY_DESCRIPTIONS = {
  A: 'Prompt A (Basic Zero-Shot): Write directly and cleanly with minimal structural scaffolding or templates.',
  B: 'Prompt B (Structured RCTFC): Strictly organize output around Role, Context, Task, Format (H2/H3 hierarchy + Markdown tables), and Grounding Constraints.',
  C: 'Prompt C (Structured + Few-Shot + CoT Checklist): Apply RCTFC structure with concrete endpoint/table/step exemplars, `<PLACEHOLDER>` markers for omitted config values, and an internal Chain-of-Thought check ensuring every feature F1..Fn is verified.',
};

const AUDIENCE_INSTRUCTIONS = {
  Developers:
    'Write exclusively for software engineers: prioritize architecture, interfaces/endpoints, schemas, CLI commands, environment configuration, and operational invariants. Frame usage steps as developer integration/setup workflows rather than non-technical analogies.',
  'End Users':
    'Write exclusively for non-technical ordinary users: avoid raw code dumps, protocol internals, and developer jargon; translate capabilities into clear, everyday step-by-step tasks and outcomes.',
  Both:
    'Serve a dual audience: provide full engineering precision in technical sections while keeping user instructions and onboarding steps plain-language and accessible.',
};

const DETAIL_INSTRUCTIONS = {
  Beginner:
    'Beginner depth: explain technical terms briefly, define prerequisites clearly, break setup and usage into small numbered steps, and avoid assuming prior system knowledge.',
  Intermediate:
    'Intermediate depth: balance clear architectural overview with practical configuration tables, concrete commands/examples, and real-world workflows without over-explaining basics.',
  Expert:
    'Expert depth: maximize technical precision—cover exact interface contracts, data/control flow, invariants, failure/retry behavior, security boundaries, and production configuration; skip introductory hand-holding.',
};

const TONE_INSTRUCTIONS = {
  Formal:
    'Formal tone: objective, authoritative third-person technical prose (no slang, contractions, or emojis; Stripe/IEEE-grade precision).',
  Friendly:
    'Friendly tone: warm, encouraging second-person ("you") phrasing with clear transitions and approachable explanations.',
  Concise:
    'Concise tone: maximum information density with minimal prose—use tight bullet points, compact tables, and short sentences; eliminate filler, repetition, and lengthy intros.',
};

const FORMAT_INSTRUCTIONS = {
  README: {
    technical:
      'Structure as a GitHub README technical core: 1) Overview & Features Mapping, 2) Tech Stack & Prerequisites, 3) Quick Start Installation & Environment Variables, 4) Architecture & Endpoints/Commands Table, 5) Security & Operational Notes.',
    userGuide:
      'Structure as a concise Usage Guide for a README: 1) Quick Overview, 2) Step-by-Step Usage Walkthrough for each feature, 3) Troubleshooting Tips.',
    faq: 'Include 6–8 practical README FAQs covering installation, configuration keys, core usage, and troubleshooting.',
  },
  'User Guide': {
    technical:
      'Structure as a concise System Prerequisites & Administrator Setup Reference (keep developer jargon minimal so the End-User Guide remains primary): 1) Required Runtime & Dependencies, 2) Configuration Keys Table, 3) Service Launch Checklist.',
    userGuide:
      'Structure as a comprehensive, primary End-User Manual: 1) Welcome & What the Software Does, 2) Getting Started Step-by-Step, 3) Detailed Feature-by-Feature Walkthroughs, 4) Best Practices & Common Troubleshooting.',
    faq: 'Focus on end-user onboarding, everyday workflows, and common troubleshooting questions.',
  },
  'API Reference': {
    technical:
      'Structure strictly as a formal API Reference: 1) Base Configuration & Authentication Mechanism, 2) Endpoints / Commands Reference Table (Method, Path, Purpose, Auth), 3) Request & Response Examples using fenced code blocks, 4) Environment Variables & Configuration Keys, 5) Error Handling & Rate/Operational Notes.',
    userGuide:
      'Structure as a Developer Quickstart for API Consumers: 1) Prerequisites & Authentication Setup, 2) Making Your First Request Step-by-Step, 3) Interpreting Responses & Common Errors.',
    faq: 'Focus on API authentication, endpoints, payload expectations, configuration keys, and integration errors.',
  },
  'Technical Design Doc': {
    technical:
      'Structure strictly as an Engineering Technical Design Document (TDD): 1) Executive Technical Summary & Architectural Goals, 2) System Architecture & Component Responsibilities, 3) Data Flow & Interface/API Contracts, 4) Technology Stack & Infrastructure Requirements, 5) Security, Reliability & Known Design Gaps.',
    userGuide:
      'Structure as an Operational & Integration Runbook: 1) Deployment Prerequisites, 2) End-to-End Operational Workflow, 3) Verification & Maintenance Checklist.',
    faq: 'Focus on architectural trade-offs, scalability/reliability boundaries, security invariants, and deployment dependencies.',
  },
  'FAQ Page': {
    technical:
      'Structure as a compact Technical Quick-Reference Table (Tech Stack, Endpoints/Commands, Required Environment Variables) supporting the main FAQ page.',
    userGuide:
      'Structure as a brief Getting Started Checklist (3–5 concise numbered steps) supporting the main FAQ page.',
    faq: 'Generate 8–10 comprehensive, categorized FAQs grouped under clear topic headings (`## Getting Started`, `## Core Features`, `## Technical & Configuration`, `## Troubleshooting`).',
  },
};

function formatFeaturesList(features) {
  return features.map((f, i) => `${i + 1}. ${f}`).join('\n');
}

function slugifyAnchor(heading) {
  return String(heading || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function getFactorBundle(input) {
  const docFormat = input.docFormat || 'README';
  const targetAudience = input.targetAudience || 'Both';
  const detailLevel = input.detailLevel || 'Intermediate';
  const tone = input.tone || 'Formal';
  const strategy = input.strategy || 'C';

  const fmtInstr = FORMAT_INSTRUCTIONS[docFormat] || FORMAT_INSTRUCTIONS.README;
  const audienceInstructions = AUDIENCE_INSTRUCTIONS[targetAudience] || AUDIENCE_INSTRUCTIONS.Both;
  const detailInstructions = DETAIL_INSTRUCTIONS[detailLevel] || DETAIL_INSTRUCTIONS.Intermediate;
  const toneInstructions = TONE_INSTRUCTIONS[tone] || TONE_INSTRUCTIONS.Formal;
  const strategyGuidance = STRATEGY_DESCRIPTIONS[strategy] || STRATEGY_DESCRIPTIONS.C;

  // Calibrate token budget to Detail Level and Concise tone
  const baseTechTokens = detailLevel === 'Expert' ? 2600 : detailLevel === 'Beginner' ? 1600 : 2100;
  const baseGuideTokens = detailLevel === 'Beginner' ? 2000 : detailLevel === 'Expert' ? 1400 : 1700;
  const toneMultiplier = tone === 'Concise' ? 0.72 : 1;

  return {
    docFormat,
    targetAudience,
    detailLevel,
    tone,
    strategy,
    fmtInstr,
    audienceInstructions,
    detailInstructions,
    toneInstructions,
    strategyGuidance,
    techMaxTokens: Math.round(baseTechTokens * toneMultiplier),
    guideMaxTokens: Math.round(baseGuideTokens * toneMultiplier),
    faqMaxTokens: tone === 'Concise' ? 1150 : 1600,
  };
}

async function buildSectionPrompt(sectionKey, input, sourceOfTruthJson) {
  const factors = getFactorBundle(input);
  const keyFeatures = formatFeaturesList(input.keyFeatures || []);
  const shared = {
    softwareName: input.softwareName,
    targetAudience: factors.targetAudience,
    audienceInstructions: factors.audienceInstructions,
    detailLevel: factors.detailLevel,
    detailInstructions: factors.detailInstructions,
    tone: factors.tone,
    toneInstructions: factors.toneInstructions,
    docFormat: factors.docFormat,
    strategy: factors.strategy,
    strategyGuidance: factors.strategyGuidance,
    keyFeatures,
    technicalDetails: input.technicalDetails,
    sourceOfTruthJson,
  };

  if (sectionKey === 'technical') {
    return buildPrompt('step2-technical.txt', {
      ...shared,
      formatInstructions: factors.fmtInstr.technical,
    });
  }
  if (sectionKey === 'userGuide') {
    return buildPrompt('step3-user-guide.txt', {
      ...shared,
      formatInstructions: factors.fmtInstr.userGuide,
    });
  }
  return buildPrompt('step4-faq.txt', {
    ...shared,
    formatInstructions: factors.fmtInstr.faq,
  });
}

/**
 * Deterministically assemble verified sections according to Documentation Format AND Target Audience (< 2 ms).
 */
function assembleFinalDocument({ input, sourceOfTruth, sections, accuracyScore }) {
  const name = input.softwareName;
  const summary = sourceOfTruth?.summary || '';
  const fmt = input.docFormat || 'README';
  const audience = input.targetAudience || 'Both';
  const features = Array.isArray(sourceOfTruth?.features) ? sourceOfTruth.features : [];
  const endpoints = Array.isArray(sourceOfTruth?.endpointsOrCommands)
    ? sourceOfTruth.endpointsOrCommands
    : [];
  const configKeys = Array.isArray(sourceOfTruth?.configuration) ? sourceOfTruth.configuration : [];
  const unknowns = Array.isArray(sourceOfTruth?.unknownsOrGaps) ? sourceOfTruth.unknownsOrGaps : [];

  const featuresTable = features.length
    ? [
        '| ID | Feature | Description |',
        '| :--- | :--- | :--- |',
        ...features.map((f) => `| \`${f.id}\` | **${f.name}** | ${f.description} |`),
      ].join('\n')
    : '';

  const apiSummaryTable =
    endpoints.length || configKeys.length
      ? [
          '| Interface / Key | Value | Category |',
          '| :--- | :--- | :--- |',
          ...endpoints.map((ep) => `| Endpoint / Command | \`${ep}\` | Interface |`),
          ...configKeys.map((k) => `| Environment Key | \`${k}\` | Configuration |`),
        ].join('\n')
      : '';

  let orderedParts;

  if (fmt === 'User Guide') {
    orderedParts = [
      featuresTable ? { title: 'What You Can Do (Key Features)', body: featuresTable } : null,
      {
        title: audience === 'Developers' ? 'Developer Usage & Onboarding Guide' : 'Step-by-Step User Guide',
        body: sections.userGuide,
      },
      { title: 'Frequently Asked Questions', body: sections.faq },
      audience === 'End Users'
        ? { title: 'System Requirements & Setup Notes', body: sections.technical }
        : { title: 'Administrator & System Prerequisites', body: sections.technical },
    ].filter(Boolean);
  } else if (fmt === 'API Reference') {
    orderedParts = [
      apiSummaryTable ? { title: 'Interfaces & Configuration Index', body: apiSummaryTable } : null,
      { title: 'API Specification & Reference', body: sections.technical },
      audience !== 'Developers'
        ? { title: 'API Consumer Quickstart', body: sections.userGuide }
        : { title: 'Developer Integration Quickstart', body: sections.userGuide },
      { title: 'API & Integration FAQ', body: sections.faq },
    ].filter(Boolean);
  } else if (fmt === 'Technical Design Doc') {
    const gapsBlock = unknowns.length
      ? unknowns.map((g) => `- ${g}`).join('\n')
      : '- All core components specified in input.';
    orderedParts = [
      featuresTable ? { title: '1. Scope & Capability Matrix', body: featuresTable } : null,
      { title: '2. Architecture & Component Design', body: sections.technical },
      {
        title: audience === 'Developers' ? '3. Deployment & Integration Runbook' : '3. Operational & User Workflow',
        body: sections.userGuide,
      },
      { title: '4. Open Questions & Deployment Assumptions', body: gapsBlock },
      { title: '5. Design FAQ', body: sections.faq },
    ].filter(Boolean);
  } else if (fmt === 'FAQ Page') {
    orderedParts = [
      { title: 'Frequently Asked Questions', body: sections.faq },
      { title: 'Quick-Start Checklist', body: sections.userGuide },
      audience === 'End Users'
        ? null
        : { title: 'Technical Quick Reference', body: sections.technical },
    ].filter(Boolean);
  } else {
    // README (adapts section order & framing to Target Audience)
    if (audience === 'End Users') {
      orderedParts = [
        featuresTable ? { title: 'Key Features', body: featuresTable } : null,
        { title: 'Getting Started & Usage Guide', body: sections.userGuide },
        { title: 'Frequently Asked Questions', body: sections.faq },
        { title: 'Prerequisites & Setup Reference', body: sections.technical },
      ].filter(Boolean);
    } else if (audience === 'Developers') {
      orderedParts = [
        featuresTable ? { title: 'Key Features', body: featuresTable } : null,
        { title: 'Architecture, Setup & API Reference', body: sections.technical },
        { title: 'Developer Quickstart & Workflows', body: sections.userGuide },
        { title: 'Developer FAQ', body: sections.faq },
      ].filter(Boolean);
    } else {
      orderedParts = [
        featuresTable ? { title: 'Key Features', body: featuresTable } : null,
        { title: 'Technical Overview, Setup & API', body: sections.technical },
        { title: 'Usage Guide', body: sections.userGuide },
        { title: 'Frequently Asked Questions', body: sections.faq },
      ].filter(Boolean);
    }
  }

  const tocLines = orderedParts.map((p) => `- [${p.title}](#${slugifyAnchor(p.title)})`);

  return [
    `# ${name} — ${fmt}`,
    '',
    `> **Format:** ${fmt} · **Target Audience:** ${audience} · **Detail Level:** ${input.detailLevel} · **Tone:** ${input.tone} · **Strategy:** Prompt ${input.strategy || 'C'} · **Verification Score:** ${accuracyScore}/100`,
    '',
    summary ? `${summary}\n` : '',
    '## Table of Contents',
    ...tocLines,
    '',
    ...orderedParts.flatMap((p) => ['---', '', `## ${p.title}`, '', p.body || '', '']),
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();
}

function normalizeVerification(raw) {
  const supportedClaims = Array.isArray(raw?.supportedClaims) ? raw.supportedClaims : [];
  const unclearClaims = Array.isArray(raw?.unclearClaims) ? raw.unclearClaims : [];
  const unsupportedClaims = Array.isArray(raw?.unsupportedClaims) ? raw.unsupportedClaims : [];
  const missingFeatures = Array.isArray(raw?.missingFeatures) ? raw.missingFeatures : [];
  const rawScore = Number(raw?.accuracyScore);
  const accuracyScore = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : Math.max(0, 100 - unsupportedClaims.length * 12 - unclearClaims.length * 4 - missingFeatures.length * 6);

  return {
    accuracyScore,
    summary: raw?.summary || 'Verification completed against Source of Truth JSON.',
    supportedClaims,
    unclearClaims,
    unsupportedClaims,
    missingFeatures,
  };
}

/**
 * Execute the full 6-step prompt-chaining documentation pipeline.
 * Emits step progress via `onStep(event)` for real-time SSE updates.
 */
export async function runDocumentationPipeline(input, { onStep, persist = true } = {}) {
  const emit = (payload) => {
    if (typeof onStep === 'function') onStep(payload);
  };

  const startedAt = Date.now();
  const promptsUsed = {};
  const stepTimings = {};
  const factors = getFactorBundle(input);
  const keyFeaturesText = formatFeaturesList(input.keyFeatures);
  let modelUsed = '';
  let isDemo = false;

  // STEP 1: Input Analysis -> Source of Truth JSON
  emit({ step: 1, key: 'analysis', label: 'Input Analysis', status: 'running' });
  const p1 = await buildPrompt('step1-analysis.txt', {
    softwareName: input.softwareName,
    targetAudience: input.targetAudience,
    docFormat: input.docFormat,
    detailLevel: input.detailLevel,
    tone: input.tone,
    keyFeatures: keyFeaturesText,
    technicalDetails: input.technicalDetails,
  });
  promptsUsed.step1 = p1;
  const r1 = await callClaude({
    prompt: p1,
    temperature: 0.1,
    maxTokens: 2200,
    jsonMode: true,
    stepHint: 'step1',
    contextPayload: { input },
  });
  modelUsed = r1.model;
  isDemo = r1.isDemo;
  stepTimings.analysis = r1.durationMs;
  const sourceOfTruth = extractJsonFromText(r1.text);
  const sourceOfTruthJson = JSON.stringify(sourceOfTruth, null, 2);
  emit({ step: 1, key: 'analysis', label: 'Input Analysis', status: 'done', durationMs: r1.durationMs });

  // STEPS 2, 3, 4: Run Technical Explanation, User Instructions, and FAQ Generation in parallel
  emit({ step: 2, key: 'technical', label: 'Technical Explanation', status: 'running' });
  emit({ step: 3, key: 'userGuide', label: 'User Instructions', status: 'running' });
  emit({ step: 4, key: 'faq', label: 'FAQ Generation', status: 'running' });

  const [p2, p3, p4] = await Promise.all([
    buildSectionPrompt('technical', input, sourceOfTruthJson),
    buildSectionPrompt('userGuide', input, sourceOfTruthJson),
    buildSectionPrompt('faq', input, sourceOfTruthJson),
  ]);

  promptsUsed.step2 = p2;
  promptsUsed.step3 = p3;
  promptsUsed.step4 = p4;

  const [r2, r3, r4] = await Promise.all([
    callClaude({
      prompt: p2,
      temperature: factors.tone === 'Concise' ? 0.15 : 0.25,
      maxTokens: factors.techMaxTokens,
      stepHint: 'step2',
      contextPayload: { input, sourceOfTruth },
    }).then((res) => {
      emit({ step: 2, key: 'technical', label: 'Technical Explanation', status: 'done', durationMs: res.durationMs });
      return res;
    }),
    callClaude({
      prompt: p3,
      temperature: factors.tone === 'Friendly' ? 0.35 : 0.25,
      maxTokens: factors.guideMaxTokens,
      stepHint: 'step3',
      contextPayload: { input, sourceOfTruth },
    }).then((res) => {
      emit({ step: 3, key: 'userGuide', label: 'User Instructions', status: 'done', durationMs: res.durationMs });
      return res;
    }),
    callClaude({
      prompt: p4,
      temperature: 0.2,
      maxTokens: factors.faqMaxTokens,
      stepHint: 'step4',
      contextPayload: { input, sourceOfTruth },
    }).then((res) => {
      emit({ step: 4, key: 'faq', label: 'FAQ Generation', status: 'done', durationMs: res.durationMs });
      return res;
    }),
  ]);

  stepTimings.technical = r2.durationMs;
  stepTimings.userGuide = r3.durationMs;
  stepTimings.faq = r4.durationMs;
  const technicalDoc = r2.text;
  const userGuideDoc = r3.text;
  const faqDoc = r4.text;

  // STEP 5: Verification
  emit({ step: 5, key: 'verification', label: 'Verification Audit', status: 'running' });
  const p5 = await buildPrompt('step5-verification.txt', {
    sourceOfTruthJson,
    technicalDoc,
    userGuideDoc,
    faqDoc,
  });
  promptsUsed.step5 = p5;
  const r5 = await callClaude({
    prompt: p5,
    temperature: 0.1,
    maxTokens: 2400,
    jsonMode: true,
    preferredProvider: resolveVerifierProvider(),
    stepHint: 'step5',
    contextPayload: { input, sourceOfTruth },
  });
  stepTimings.verification = r5.durationMs;
  const verification = normalizeVerification(extractJsonFromText(r5.text));
  emit({
    step: 5,
    key: 'verification',
    label: 'Verification Audit',
    status: 'done',
    durationMs: r5.durationMs,
    accuracyScore: verification.accuracyScore,
  });

  // STEP 6: Instant Deterministic Final Assembly (< 2 ms)
  emit({ step: 6, key: 'assembly', label: 'Final Assembly', status: 'running' });
  const assemblyStart = Date.now();
  const assembledDoc = assembleFinalDocument({
    input,
    sourceOfTruth,
    sections: { technical: technicalDoc, userGuide: userGuideDoc, faq: faqDoc },
    accuracyScore: verification.accuracyScore,
  });
  promptsUsed.step6 = 'Deterministic multi-factor TOC assembly (no LLM re-copy latency)';
  stepTimings.assembly = Date.now() - assemblyStart;
  emit({ step: 6, key: 'assembly', label: 'Final Assembly', status: 'done', durationMs: stepTimings.assembly });

  const recordPayload = {
    input,
    sourceOfTruth,
    sections: {
      technical: technicalDoc,
      userGuide: userGuideDoc,
      faq: faqDoc,
      assembled: assembledDoc,
    },
    verification,
    promptsUsed,
    metadata: {
      model: modelUsed,
      isDemo,
      totalDurationMs: Date.now() - startedAt,
      stepTimings,
    },
  };

  if (persist) {
    return saveDocument(recordPayload);
  }
  return recordPayload;
}

/**
 * Regenerate a single section (technical | userGuide | faq | assembled) and re-run verification.
 */
export async function regenerateSection({ documentId, sectionKey, existingDoc }) {
  const doc = existingDoc || (documentId ? await getDocumentById(documentId) : null);
  if (!doc) {
    throw new Error('Document not found for section regeneration.');
  }

  const { input, sourceOfTruth } = doc;
  const sourceOfTruthJson = JSON.stringify(sourceOfTruth, null, 2);
  const factors = getFactorBundle(input);
  const sections = { ...doc.sections };

  if (sectionKey === 'technical') {
    const prompt = await buildSectionPrompt('technical', input, sourceOfTruthJson);
    const res = await callClaude({
      prompt,
      temperature: factors.tone === 'Concise' ? 0.15 : 0.25,
      maxTokens: factors.techMaxTokens,
      stepHint: 'step2',
      contextPayload: { input, sourceOfTruth },
    });
    sections.technical = res.text;
  } else if (sectionKey === 'userGuide') {
    const prompt = await buildSectionPrompt('userGuide', input, sourceOfTruthJson);
    const res = await callClaude({
      prompt,
      temperature: factors.tone === 'Friendly' ? 0.35 : 0.25,
      maxTokens: factors.guideMaxTokens,
      stepHint: 'step3',
      contextPayload: { input, sourceOfTruth },
    });
    sections.userGuide = res.text;
  } else if (sectionKey === 'faq') {
    const prompt = await buildSectionPrompt('faq', input, sourceOfTruthJson);
    const res = await callClaude({
      prompt,
      temperature: 0.2,
      maxTokens: factors.faqMaxTokens,
      stepHint: 'step4',
      contextPayload: { input, sourceOfTruth },
    });
    sections.faq = res.text;
  } else if (sectionKey !== 'assembled') {
    throw new Error(`Unsupported section "${sectionKey}".`);
  }

  // Re-run Step 5 verification after section edit
  const p5 = await buildPrompt('step5-verification.txt', {
    sourceOfTruthJson,
    technicalDoc: sections.technical,
    userGuideDoc: sections.userGuide,
    faqDoc: sections.faq,
  });
  const r5 = await callClaude({
    prompt: p5,
    temperature: 0.1,
    maxTokens: 2400,
    jsonMode: true,
    preferredProvider: resolveVerifierProvider(),
    stepHint: 'step5',
    contextPayload: { input, sourceOfTruth },
  });
  const verification = normalizeVerification(extractJsonFromText(r5.text));

  // Re-assemble Step 6 deterministically
  sections.assembled = assembleFinalDocument({
    input,
    sourceOfTruth,
    sections,
    accuracyScore: verification.accuracyScore,
  });

  if (doc.id) {
    return updateDocument(doc.id, { sections, verification });
  }
  return { ...doc, sections, verification };
}
