import { NextRequest, NextResponse } from "next/server";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractMetrics, buildDeterministicFindings } from "@/lib/analyse-text";
import { buildConsensus, reviewWithGemini, reviewWithGrok } from "@/lib/ai-review";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Please upload a PDF BRSR report." }, { status: 400 });
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json({ error: "Only PDF files are supported." }, { status: 400 });
    }
    const maxMb = Number(process.env.MAX_PDF_MB || 12);
    if (file.size > maxMb * 1024 * 1024) return NextResponse.json({ error: `PDF exceeds the ${maxMb} MB upload limit.` }, { status: 413 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await getDocument({ data: bytes, useSystemFonts: true, isEvalSupported: false }).promise;
    if (pdf.numPages > 120) return NextResponse.json({ error: "This prototype supports up to 120 pages per report." }, { status: 413 });

    const pages: Array<{ page: number; text: string }> = [];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const text = content.items.map((item: any) => "str" in item ? item.str : "").join(" ");
      pages.push({ page: pageNo, text: text.replace(/\s+/g, " ").trim() });
    }
    const fullText = pages.map(p => `[PAGE ${p.page}]\n${p.text}`).join("\n\n");
    if (fullText.replace(/\s/g, "").length < 500) {
      return NextResponse.json({
        error: "Very little selectable text was found. This may be a scanned PDF. Run OCR on the document or upload a text-based BRSR PDF."
      }, { status: 422 });
    }

    const metrics = extractMetrics(pages);
    const deterministicFindings = buildDeterministicFindings(pages, metrics);
    const summary = `Pages: ${pdf.numPages}. Extracted metrics: ${metrics.length}. Deterministic findings: ${deterministicFindings.map(f => `${f.pillar}: ${f.title} — ${f.description}`).join("\n")}`;
    const [gemini, grok] = await Promise.all([
      reviewWithGemini(fullText, summary),
      reviewWithGrok(fullText, summary)
    ]);
    const modelReviews = [gemini, grok];
    const consensusFindings = buildConsensus(modelReviews);

    return NextResponse.json({
      fileName: file.name,
      pages: pdf.numPages,
      characters: fullText.length,
      metrics,
      deterministicFindings,
      modelReviews,
      consensusFindings,
      limitations: [
        "This is an experimental disclosure-screening tool, not a certified ESG rating or assurance opinion.",
        "A missing extracted phrase does not prove that the company omitted the disclosure; wording, PDF layout or extraction limitations may explain it.",
        "AI findings are model-generated hypotheses and must be checked against the original report.",
        "The prototype supports text-based PDFs. Scanned/image-only PDFs require OCR before analysis.",
        "The PDF is processed in memory by this API route and is not intentionally stored by the application."
      ],
      analysedAt: new Date().toISOString()
    });
  } catch (error) {
    console.error("TruthScan analysis error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to analyse this PDF." }, { status: 500 });
  }
}
