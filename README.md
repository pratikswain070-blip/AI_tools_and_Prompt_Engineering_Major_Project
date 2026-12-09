# DocForge AI — AI-Based Technical Documentation Assistant

> **College Case Study 18: AI and Prompt Engineering (B.Tech CSE 2025–29)**  
> Converts rough software specifications into dual-audience documentation (Developers & End Users) using a **6-step prompt-chaining pipeline** and **automated claim verification**.

---

## Web Application Features

1. **6-Step Prompt Chaining (`prompts/` + `server/services/pipeline.js`)**
   - **Step 1 — Input Analysis:** Extracts features, tech stack, endpoints, requirements, and unknowns into a canonical **Source of Truth JSON**.
   - **Step 2 — Technical Documentation:** Generates developer architecture, stack, setup, and API/CLI references grounded in Step 1 JSON and user context.
   - **Step 3 — User Instructions:** Translates capabilities into plain-language, step-by-step end-user guides.
   - **Step 4 — FAQ Generation:** Produces 6–10 grounded Q&A pairs.
   - **Step 5 — Verification Audit:** Compares every claim against the Source of Truth JSON, classifying claims as **Verified**, **Unclear**, or **Unsupported** with an **Accuracy Score (0–100)**.
   - **Step 6 — Final Assembly:** Packages verified sections into the chosen format (`README`, `User Guide`, `API Reference`, `Technical Design Doc`, `FAQ Page`) with a Table of Contents.
2. **Excel (.xlsx) + Live Google Sheet Database, Batch Automation & Multi-Format Export**
   - Automatic Excel workbook persistence (`server/data/docforge_database.xlsx` with `Documents` & `Verification_Logs` sheets) with search, filter, reopen, single-section regeneration, delete, and direct `.xlsx` download.
   - Optional real-time **Google Sheets Web App Sync** via Google Apps Script (`scripts/google_apps_script.gs` + `GOOGLE_SHEET_WEBHOOK_URL` in `.env`) with in-app setup guide, connection test, and full sync button.
   - Batch upload (`.xlsx` / `.json` / `.csv`) in **History** saving generated artifacts automatically to `generated/`.
   - Downloadable exports in **Markdown (`.md`)**, **HTML (`.html`)**, and **PDF (`.pdf`)**.

---

## Standalone Case Study Deliverables (`deliverables/`)

Generated via `npm run deliverables` ([generateDeliverables.js](file:///Users/pratikswain/Desktop/aiprompt/majorproject/server/scripts/generateDeliverables.js)):
- `deliverables/01_Three_Prompts_and_Comparison_Report.pdf`
- `deliverables/02_Generated_User_Guide_and_Technical_Doc.pdf`
- `deliverables/03_Five_Test_Cases_and_Verification_Report.pdf`
- `deliverables/04_Workflow_Diagram.svg`
- `deliverables/05_Case_Study_18_Final_Report.pdf`

---

## Project Structure

```text
majorproject/
├── .env.example
├── .gitignore
├── package.json
├── README.md
├── deliverables/                 # Standalone PDFs & SVG workflow diagram
├── prompts/                      # Prompt templates with {{placeholders}}
├── generated/                    # Batch automation outputs
├── server/
│   ├── index.js
│   ├── config.js
│   ├── data/
│   ├── middleware/
│   ├── routes/
│   │   ├── batch.js
│   │   ├── documents.js
│   │   ├── generate.js
│   │   └── health.js
│   ├── scripts/
│   │   └── generateDeliverables.js
│   └── services/
├── client/
│   └── src/
│       ├── components/
│       └── pages/
│           ├── HomePage.jsx
│           ├── GeneratorPage.jsx
│           └── HistoryPage.jsx
└── tests/
    ├── api.test.js
    └── pipeline.test.js
```

---

## Setup & Run Instructions

### 1. Configure Environment
```bash
cp .env.example .env
```
Set `GEMINI_API_KEY` and/or `GROQ_API_KEY` (or `ANTHROPIC_API_KEY`) inside `.env`.
When both `GEMINI_API_KEY` and `GROQ_API_KEY` are set, DocForge AI uses Gemini for generation with automatic Groq failover, and uses Groq independently for Step 5 verification.

### 2. Install Dependencies
```bash
npm install
npm run install:all
```

### 3. Run in Development
```bash
npm run dev
```
- Frontend (Vite + React): `http://localhost:5173`
- Backend API (Express): `http://localhost:3001`

### 4. Production Build, Tests & Deliverables
```bash
npm run build
npm test
npm run deliverables
```
