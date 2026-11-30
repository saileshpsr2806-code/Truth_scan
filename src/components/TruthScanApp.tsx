
"use client";

import { useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  FileSearch,
  ShieldCheck,
  UploadCloud
} from "lucide-react";

import type {
  AnalysisResult,
  Finding,
  ModelReview
} from "@/lib/types";

// --------------------------------------------------
// HELPER FUNCTIONS
// --------------------------------------------------

function severityClass(severity: string) {
  const value = severity.toLowerCase();

  if (value === "high") return "tag high";
  if (value === "medium") return "tag medium";

  return "tag low";
}

// --------------------------------------------------
// FINDINGS COMPONENT
// --------------------------------------------------

function Findings({
  title,
  items
}: {
  title: string;
  items: Finding[];
}) {
  return (
    <section className="panel">
      <h2 className="section-title">{title}</h2>

      <p className="muted">{items.length} finding(s)</p>

      {items.length === 0 ? (
        <p className="muted" style={{ marginTop: 18 }}>
          No findings in this category, or the model did not return any.
        </p>
      ) : (
        <div className="result-list">
          {items.map((f) => (
            <article className="finding" key={f.id}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                  alignItems: "flex-start"
                }}
              >
                <h3>{f.title}</h3>

                <span className={severityClass(f.severity)}>
                  {f.severity}
                </span>
              </div>

              <div className="muted">
                {f.pillar} · {f.source}
                {f.sourcePage ? ` · Page ${f.sourcePage}` : ""}
              </div>

              <p>{f.description}</p>

              {f.evidence && (
                <p>
                  <strong>Evidence:</strong> “{f.evidence}”
                </p>
              )}

              <p>
                <strong>Suggested review:</strong> {f.recommendation}
              </p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

// --------------------------------------------------
// AI MODEL CARD COMPONENT
// --------------------------------------------------

function ModelCard({ review }: { review: ModelReview }) {
  const status =
    review.status === "success"
      ? "Connected · review complete"
      : review.status === "not_configured"
        ? "API key not configured"
        : "Review failed";

  return (
    <div className="model-card">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 8
        }}
      >
        <strong>{review.provider}</strong>

        <span className="tag">{review.status}</span>
      </div>

      <p className="model-status" style={{ marginTop: 8 }}>
        Model: {review.model}
      </p>

      <p className="muted">{status}</p>

      {review.summary && (
        <p className="muted">{review.summary}</p>
      )}

      {review.error && (
        <p className="error" style={{ marginTop: 9 }}>
          {review.error}
        </p>
      )}

      <div className="muted" style={{ marginTop: 8 }}>
        {review.findings.length} model finding(s)
      </div>
    </div>
  );
}

// --------------------------------------------------
// PDF TEXT EXTRACTION
// PDF.js IS LOADED ONLY WHEN ANALYSIS STARTS
// --------------------------------------------------

async function extractPdfText(file: File) {
  // Dynamically import PDF.js in the browser
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");

  // Configure the PDF.js worker
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

  // Read the selected PDF
  const buffer = await file.arrayBuffer();

  const pdf = await pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true
  }).promise;

  const pages: { page: number; text: string }[] = [];

  let failedPages = 0;

  // Extract text page by page
  for (let i = 1; i <= pdf.numPages; i++) {
    try {
      const page = await pdf.getPage(i);

      const content = await page.getTextContent();

      const text = content.items
        .map((item) => {
          if ("str" in item && typeof item.str === "string") {
            return item.str;
          }

          return "";
        })
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      if (text.length > 0) {
        pages.push({
          page: i,
          text
        });
      } else {
        failedPages++;
      }

      page.cleanup();

    } catch (error) {
      console.error(
        `Page ${i} extraction failed:`,
        error
      );

      failedPages++;
    }
  }

  return {
    pages,
    totalPages: pdf.numPages,
    failedPages
  };
}

// --------------------------------------------------
// MAIN TRUTHSCAN APPLICATION
// --------------------------------------------------

export default function TruthScanApp() {
  const inputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [result, setResult] = useState<AnalysisResult | null>(null);

  // ------------------------------------------------
  // ANALYSE BRSR REPORT
  // ------------------------------------------------

  async function analyse() {
    if (!file) return;

    setLoading(true);
    setError("");
    setResult(null);

    try {
      // STEP 1: Extract PDF text in the browser

      const extracted = await extractPdfText(file);

      if (extracted.pages.length === 0) {
        throw new Error(
          "No selectable text could be extracted. This PDF may be scanned and require OCR."
        );
      }

      // STEP 2: Prepare extracted report data

      const payload = {
        fileName: file.name,
        pages: extracted.pages,
        totalPages: extracted.totalPages,
        failedPages: extracted.failedPages
      };

      // STEP 3: Send extracted text to the backend
      // The original PDF is not uploaded to Vercel.

      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      // STEP 4: Read the server response

      const raw = await response.text();

      let data: {
        error?: string;
      } & Partial<AnalysisResult>;

      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(
          `Server response error (${response.status}): ${raw.slice(0, 250)}`
        );
      }

      if (!response.ok) {
        throw new Error(
          data.error || "Analysis failed. Please try again."
        );
      }

      // STEP 5: Display analysis results

      setResult(data as AnalysisResult);

    } catch (e) {
      console.error("TruthScan analysis error:", e);

      setError(
        e instanceof Error
          ? e.message
          : "Unable to analyse the report."
      );

    } finally {
      setLoading(false);
    }
  }

  // ------------------------------------------------
  // DERIVED ANALYSIS VALUES
  // ------------------------------------------------

  const allModelFindings =
    result?.modelReviews.flatMap((r) => r.findings) || [];

  const allFindings = result
    ? [...result.deterministicFindings, ...allModelFindings]
    : [];

  const highCount = allFindings.filter(
    (f) => f.severity === "High"
  ).length;

  const env =
    result?.metrics.filter(
      (m) => m.pillar === "Environmental"
    ).length || 0;

  const social =
    result?.metrics.filter(
      (m) => m.pillar === "Social"
    ).length || 0;

  const governance =
    result?.metrics.filter(
      (m) => m.pillar === "Governance"
    ).length || 0;

  const pillarCounts = [
    { label: "Environmental", count: env },
    { label: "Social", count: social },
    { label: "Governance", count: governance }
  ];

  // ------------------------------------------------
  // USER INTERFACE
  // ------------------------------------------------

  return (
    <main className="shell">

      {/* HEADER */}

      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <FileSearch size={21} />
          </div>

          <span>TRUTHSCAN</span>
        </div>

        <span className="pill">
          BRSR DISCLOSURE INTELLIGENCE
        </span>
      </header>

      {/* HERO SECTION */}

      <section className="hero">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            color: "#bde0ca",
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: ".12em",
            marginBottom: 15
          }}
        >
          <ShieldCheck size={17} />
          EVIDENCE-LED ESG SCREENING
        </div>

        <h1>Look beyond the ESG claims.</h1>

        <p>
          Upload a company’s Business Responsibility and
          Sustainability Report. TruthScan extracts ESG
          disclosures, runs transparent validation checks,
          and asks Gemini and Grok to independently review
          the evidence.
        </p>
      </section>

      {/* PDF UPLOAD SECTION */}

      <section
        className="panel"
        style={{ marginBottom: 17 }}
      >
        <h2 className="section-title">
          1. Upload BRSR report
        </h2>

        <p className="muted">
          Use a text-based PDF of the company’s BRSR report.
          Text extraction takes place in your browser, allowing
          larger PDFs to be processed without uploading the
          original PDF to the Vercel API.
        </p>

        <div className="upload">
          <UploadCloud
            size={30}
            color="#28694c"
            style={{ margin: "0 auto 10px" }}
          />

          <strong>
            {file
              ? file.name
              : "Choose a BRSR PDF to analyse"}
          </strong>

          <p className="muted">
            {file
              ? `${(file.size / 1024 / 1024).toFixed(2)} MB`
              : "PDF format · Text is extracted in your browser."}
          </p>

          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            style={{ display: "none" }}
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setResult(null);
              setError("");
            }}
          />

          <button
            className="secondary"
            style={{ marginTop: 8 }}
            onClick={() => inputRef.current?.click()}
          >
            Browse PDF
          </button>
        </div>

        {error && (
          <div
            className="error"
            style={{ marginTop: 14 }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            marginTop: 17,
            flexWrap: "wrap"
          }}
        >
          <p className="muted" style={{ margin: 0 }}>
            Deterministic checks run even if AI keys are not configured.
          </p>

          <button
            className="primary"
            disabled={!file || loading}
            onClick={analyse}
          >
            {loading
              ? "Analysing report…"
              : "Analyse BRSR report"}

            <ArrowUpRight
              size={15}
              style={{
                display: "inline",
                verticalAlign: "middle"
              }}
            />
          </button>
        </div>
      </section>

      {/* ANALYSIS RESULTS */}

      {result && (
        <>
          {/* SUMMARY CARDS */}

          <div
            className="grid"
            style={{ marginBottom: 16 }}
          >
            <div className="stat">
              <span className="muted">
                Pages processed
              </span>

              <strong>{result.pages}</strong>

              <span className="muted">
                PDF pages
              </span>
            </div>

            <div className="stat">
              <span className="muted">
                Metrics extracted
              </span>

              <strong>{result.metrics.length}</strong>

              <span className="muted">
                Rule-based extraction
              </span>
            </div>

            <div className="stat">
              <span className="muted">
                High-severity flags
              </span>

              <strong>{highCount}</strong>

              <span className="muted">
                Across deterministic + AI findings
              </span>
            </div>
          </div>

          {/* ESG METRIC EXTRACTION */}

          <section
            className="panel"
            style={{ marginBottom: 16 }}
          >
            <h2 className="section-title">
              2. ESG disclosure extraction
            </h2>

            <p className="muted">
              Extracted metrics with their detected pillar
              and page-level evidence. Extraction is
              pattern-based in this MVP; verify values
              against the original report.
            </p>

            <div
              className="grid"
              style={{ marginTop: 15 }}
            >
              {pillarCounts.map(({ label, count }) => (
                <div className="stat" key={label}>
                  <span className="muted">
                    {label}
                  </span>

                  <strong>{count}</strong>

                  <span className="muted">
                    metric observations
                  </span>
                </div>
              ))}
            </div>

            {result.metrics.length === 0 ? (
              <p
                className="muted"
                style={{ marginTop: 16 }}
              >
                No metrics matched the initial extraction
                patterns. The report may use different
                wording or table formatting. AI review and
                text checks may still produce findings.
              </p>
            ) : (
              <div
                style={{
                  overflowX: "auto",
                  marginTop: 16
                }}
              >
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: 13
                  }}
                >
                  <thead>
                    <tr
                      style={{
                        textAlign: "left",
                        color: "#66756d",
                        borderBottom: "1px solid #e3eae5"
                      }}
                    >
                      <th style={{ padding: 10 }}>Metric</th>
                      <th style={{ padding: 10 }}>Pillar</th>
                      <th style={{ padding: 10 }}>Value</th>
                      <th style={{ padding: 10 }}>Page</th>
                      <th style={{ padding: 10 }}>Confidence</th>
                    </tr>
                  </thead>

                  <tbody>
                    {result.metrics.map((m, i) => (
                      <tr
                        key={i}
                        style={{
                          borderBottom: "1px solid #edf1ee"
                        }}
                      >
                        <td
                          style={{
                            padding: 10,
                            fontWeight: 700
                          }}
                        >
                          {m.name}

                          <div
                            className="muted"
                            style={{ maxWidth: 420 }}
                          >
                            {m.evidence}
                          </div>
                        </td>

                        <td style={{ padding: 10 }}>
                          {m.pillar}
                        </td>

                        <td style={{ padding: 10 }}>
                          {m.value ?? "—"} {m.unit}
                        </td>

                        <td style={{ padding: 10 }}>
                          {m.page}
                        </td>

                        <td style={{ padding: 10 }}>
                          {m.confidence}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* INDEPENDENT AI REVIEW */}

          <section
            className="panel"
            style={{ marginBottom: 16 }}
          >
            <h2 className="section-title">
              3. Independent AI review
            </h2>

            <p className="muted">
              Gemini and Grok receive the same page-labelled
              report text and deterministic check summary.
              Model agreement is a review signal, not proof
              of correctness.
            </p>

            <div
              className="grid"
              style={{ marginTop: 15 }}
            >
              {result.modelReviews.map((r) => (
                <ModelCard
                  key={r.provider}
                  review={r}
                />
              ))}
            </div>

            <div style={{ marginTop: 17 }}>
              <h3
                style={{
                  fontSize: 14,
                  marginBottom: 5
                }}
              >
                Cross-model agreement
              </h3>

              <p className="muted">
                Similar issues independently identified by
                both models:{" "}
                <strong>
                  {result.consensusFindings.length}
                </strong>
              </p>

              {result.consensusFindings.length > 0 && (
                <div className="result-list">
                  {result.consensusFindings.map((f) => (
                    <div className="finding" key={f.id}>
                      <strong>{f.title}</strong>

                      <p>{f.description}</p>

                      <p>
                        <strong>Evidence:</strong> {f.evidence}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* FINDINGS */}

          <div
            className="two-col"
            style={{ marginBottom: 16 }}
          >
            <Findings
              title="4. Deterministic validation findings"
              items={result.deterministicFindings}
            />

            <Findings
              title="5. AI-generated review findings"
              items={allModelFindings}
            />
          </div>

          {/* METHODOLOGY */}

          <section className="panel">
            <h2 className="section-title">
              6. Methodology and limitations
            </h2>

            <p className="muted">
              File: {result.fileName} · Analysed:{" "}
              {new Date(result.analysedAt).toLocaleString()}
            </p>

            <ul
              style={{
                paddingLeft: 20,
                color: "#65746c",
                fontSize: 13,
                lineHeight: 1.8,
                marginTop: 12
              }}
            >
              {result.limitations.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </section>
        </>
      )}

      {/* INITIAL SCREEN */}

      {!result && !loading && (
        <div
          className="grid"
          style={{ marginTop: 17 }}
        >
          <div className="panel">
            <Activity color="#28694c" />

            <h3
              className="section-title"
              style={{ marginTop: 12 }}
            >
              Environmental
            </h3>

            <p className="muted">
              Emissions, energy, water, waste and resource stewardship.
            </p>
          </div>

          <div className="panel">
            <Activity color="#28694c" />

            <h3
              className="section-title"
              style={{ marginTop: 12 }}
            >
              Social
            </h3>

            <p className="muted">
              Workforce, diversity, safety, human rights and community impact.
            </p>
          </div>

          <div className="panel">
            <AlertTriangle color="#28694c" />

            <h3
              className="section-title"
              style={{ marginTop: 12 }}
            >
              Governance
            </h3>

            <p className="muted">
              Board oversight, ethics, compliance, risk and accountability.
            </p>
          </div>
        </div>
      )}

      {/* FOOTER */}

      <footer className="footer">
        TRUTHSCAN is an experimental ESG disclosure
        screening prototype. It does not provide assurance,
        certification, legal advice or a definitive ESG
        rating. Findings must be reviewed against the
        original BRSR report. The two AI systems may share
        training-data biases and can independently produce
        errors; using two models does not eliminate bias.
      </footer>

    </main>
  );
}
