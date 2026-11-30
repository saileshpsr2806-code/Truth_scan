# TruthScan — BRSR Disclosure Intelligence

TruthScan accepts a company BRSR PDF and produces:
- ESG metric extraction (initial pattern-based coverage)
- Deterministic disclosure and numerical screening flags
- Independent Gemini and Grok review (optional API keys)
- Cross-model agreement indicators
- Evidence snippets and page references
- Explicit limitations and human-review recommendations

> This is an experimental disclosure-screening prototype, not an ESG rating, assurance opinion or greenwashing/fraud detector.

## 1. Requirements

- Node.js 20.9 or later
- npm
- A text-based BRSR PDF
- Optional Gemini API key
- Optional xAI API key

## 2. Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

The deterministic analysis works without AI API keys. To enable both AI reviewers, edit `.env.local`:

```env
GEMINI_API_KEY=your_gemini_key
GEMINI_MODEL=gemini-2.5-flash

XAI_API_KEY=your_xai_key
GROK_MODEL=grok-4.7

MAX_PDF_MB=4
```

Get keys from:
- Gemini: https://aistudio.google.com/app/apikey
- xAI: https://console.x.ai/

Never put API keys in client-side code or commit `.env.local` to GitHub.

## 3. Upload and analyse

1. Open the app.
2. Select a text-based BRSR PDF.
3. Click **Analyse BRSR report**.
4. Inspect extracted metrics, deterministic findings, Gemini review, Grok review and cross-model agreement.
5. Open the original PDF and verify every finding.

## 4. How the dual-model approach works

- The same page-labelled extracted text and deterministic check summary are sent independently to Gemini and Grok.
- Each model is instructed to return structured JSON findings with evidence, ESG pillar, severity and a recommended human-review action.
- The app displays both outputs separately.
- A lightweight title/pillar similarity check surfaces potential agreement.
- Agreement is not treated as truth; model disagreement is also useful and should be inspected.

The deterministic engine is separate from both models. It performs initial phrase-based metric extraction and disclosure-presence checks. It is intentionally conservative and should be expanded and tested against a manually labelled set of BRSR reports.

## 5. Important limitations

- The initial extractor uses regular expressions and phrase matching. BRSR tables vary widely, so it will not reliably extract every metric from every PDF.
- Scanned PDFs require OCR; the current version reports when little selectable text is found.
- Missing phrase does not prove a disclosure is absent.
- Unit, boundary and reporting-period comparability must be verified before comparing metrics.
- The AI models can hallucinate, miss evidence or share biases. Two models do not eliminate bias.
- The app processes the uploaded PDF in memory and does not intentionally store it. Configure hosting and logs responsibly.
- Large PDFs may exceed Vercel request-duration, memory or payload limits. For production, move extraction to a dedicated background-processing service.

## 6. Deploy to Vercel

1. Push this repository to GitHub.
2. In Vercel, select **Add New → Project** and import the repository.
3. Add `GEMINI_API_KEY`, `XAI_API_KEY`, `GEMINI_MODEL`, `GROK_MODEL`, and `MAX_PDF_MB` under Project Settings → Environment Variables.
4. Deploy.
5. Test with a text-based BRSR PDF.

Recommended Vercel settings:
- Framework: Next.js
- Build command: `npm run build`
- Install command: `npm install`
- Root directory: repository root

Do not commit real API keys.

## 7. Suggested next development steps

1. Add OCR for scanned BRSR reports.
2. Add robust table extraction and XBRL ingestion.
3. Build a BRSR/GRI disclosure applicability matrix by sector.
4. Add unit-aware metric normalisation and reporting-boundary checks.
5. Add year-on-year comparisons using multiple reports for the same company.
6. Add a manually labelled evaluation dataset and publish precision/recall/F1.
7. Add downloadable analyst report (PDF) with citations to report pages.

## 8. Licence and data

The application code is a prototype. When adding public BRSR datasets, preserve each source's licence, attribution, filing URL, retrieval date and known limitations. Prefer original company/NSE filings as primary evidence.
