
import { NextRequest, NextResponse } from "next/server";
import {
  extractMetrics,
  buildDeterministicFindings
} from "@/lib/analyse-text";

import {
  buildConsensus,
  reviewWithGemini,
  reviewWithGrok
} from "@/lib/ai-review";

export const runtime = "nodejs";
export const maxDuration = 120;

type PageText = {
  page: number;
  text: string;
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const fileName = String(body.fileName || "BRSR report.pdf");
    const pages = body.pages as PageText[];
    const totalPages = Number(body.totalPages || 0);
    const failedPages = Number(body.failedPages || 0);

    if (!Array.isArray(pages) || pages.length === 0) {
      return NextResponse.json(
        { error: "No extracted PDF text was received." },
        { status: 400 }
      );
    }

    // Validate extracted page data
    const validPages = pages.filter(
      p =>
        Number.isInteger(p.page) &&
        p.page > 0 &&
        typeof p.text === "string"
    );

    if (validPages.length === 0) {
      return NextResponse.json(
        { error: "No valid extracted pages were received." },
        { status: 400 }
      );
    }

    const totalCharacters = validPages.reduce(
      (sum, p) => sum + p.text.length,
      0
    );

    // Keep the request comfortably within Vercel limits
    if (totalCharacters > 1500000) {
      return NextResponse.json(
        {
          error:
            "Extracted report text is too large for this prototype. Please split the report into smaller sections."
        },
        { status: 413 }
      );
    }

    const fullText = validPages
      .map(p => `[PAGE ${p.page}]\n${p.text}`)
      .join("\n\n");

    // Step 1: Extract ESG metrics
    const metrics = extractMetrics(validPages);

    // Step 2: Deterministic validation
    const deterministicFindings =
      buildDeterministicFindings(validPages, metrics);

    const summary = `
Pages in original PDF: ${totalPages}
Pages successfully extracted: ${validPages.length}
Pages with extraction issues: ${failedPages}
Metrics extracted: ${metrics.length}

DETERMINISTIC FINDINGS:
${deterministicFindings.map(
  f => `${f.pillar}: ${f.title} — ${f.description}`
).join("\n")}
`;

    // Step 3: Independent AI reviews
    const [gemini, grok] = await Promise.all([
      reviewWithGemini(fullText, summary),
      reviewWithGrok(fullText, summary)
    ]);

    const modelReviews = [gemini, grok];

    // Step 4: Cross-model comparison
    const consensusFindings = buildConsensus(modelReviews);

    return NextResponse.json({
      fileName,
      pages: totalPages,
      extractedPages: validPages.length,
      failedPages,
      characters: fullText.length,
      metrics,
      deterministicFindings,
      modelReviews,
      consensusFindings,
      limitations: [
        "The PDF was processed in the browser. Only extracted text was sent to the analysis server.",
        "Image-only or scanned pages require OCR and may not have been analysed.",
        "Metric extraction uses pattern-based matching and may miss complex tables.",
        "AI findings are screening hypotheses and must be verified against the original report.",
        "This application is not a certified ESG rating or assurance system."
      ],
      analysedAt: new Date().toISOString()
    });

  } catch (error) {
    console.error("TruthScan error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to analyse the report."
      },
      { status: 500 }
    );
  }
}
