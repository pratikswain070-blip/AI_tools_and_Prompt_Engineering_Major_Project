# DocForge AI — Prompt Engineering Templates

Every prompt in this directory uses `{{placeholder}}` syntax resolved at runtime by `server/services/promptLoader.js`.
Lines starting with `//#` are engineering comments documenting the prompt design rationale and are stripped before sending to the LLM.

## Pipeline Prompts (6-Step Chaining Architecture)
1. `step1-analysis.txt` — Extracts a canonical "Source of Truth" JSON schema to ground all downstream steps and prevent hallucinations.
2. `step2-technical.txt` — Generates developer-facing architecture, setup, API/CLI, and configuration docs strictly bounded by Step 1 facts.
3. `step3-user-guide.txt` — Translates capabilities into plain-language, step-by-step instructions for non-technical end users.
4. `step4-faq.txt` — Produces 6–10 grounded Q&A pairs tailored to the target audience and tone.
5. `step5-verification.txt` — Acts as an automated fact-checker comparing every generated claim against Step 1's Source of Truth JSON.
6. `step6-assembly.txt` — Merges verified sections into the requested deliverable format (`README`, `User Guide`, `API Reference`, `Technical Design Doc`, `FAQ Page`) with a Table of Contents.

## Strategy Comparison Prompts
- `strategy-a-zeroshot.txt` — Minimal zero-shot baseline (few constraints, no structure).
- `strategy-b-structured.txt` — Role + Context + Task + Format + Grounding Constraints.
- `strategy-c-fewshot-cot.txt` — Structured prompt augmented with few-shot exemplars and an explicit Chain-of-Thought verification checklist.
- `compare-judge.txt` — Evaluates Strategy A, B, and C outputs across Clarity, Accuracy, Completeness, and Audience Fit.
