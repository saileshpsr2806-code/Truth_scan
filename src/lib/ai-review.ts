import type { Finding, ModelReview, Pillar, Severity } from "./types";

const schemaInstruction = `
Return ONLY valid JSON with this shape:
{
 "summary": "brief summary",
 "findings": [
  {
   "title": "short title",
   "pillar": "Environmental|Social|Governance|Unclassified",
   "severity": "High|Medium|Low|Info",
   "description": "what the report evidence says and why it merits attention",
   "evidence": "short exact quote or faithful excerpt from supplied text",
   "recommendation": "specific human-review action",
   "page": 1
  }
 ]
}
Rules:
- Only use the supplied report text. Do not invent facts, company names, figures, laws, citations or page numbers.
- Page numbers must be from the supplied page labels; otherwise use null.
- Distinguish missing evidence from evidence of poor performance.
- Never allege fraud, greenwashing, illegality or misconduct.
- Flag ambiguity, inconsistent units, unexplained metric changes, unsupported narrative claims and apparent disclosure omissions.
- Maximum 8 findings. If evidence is insufficient, say so.
`;

function safeJson(text: string): any {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Model did not return a JSON object.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

function normaliseFindings(provider: "Gemini" | "Grok", raw: any): Finding[] {
  if (!Array.isArray(raw?.findings)) return [];
  return raw.findings.slice(0, 8).map((f: any, i: number) => {
    const allowedPillars: Pillar[] = ["Environmental", "Social", "Governance", "Unclassified"];
    const allowedSeverity: Severity[] = ["High", "Medium", "Low", "Info"];
    return {
      id: `${provider.toLowerCase()}-${i + 1}`,
      title: String(f.title || "Review finding").slice(0, 140),
      pillar: allowedPillars.includes(f.pillar) ? f.pillar : "Unclassified",
      severity: allowedSeverity.includes(f.severity) ? f.severity : "Info",
      description: String(f.description || "").slice(0, 1000),
      evidence: String(f.evidence || "").slice(0, 700),
      recommendation: String(f.recommendation || "Review the original report.").slice(0, 500),
      sourcePage: Number.isInteger(f.page) && f.page > 0 ? f.page : undefined,
      source: provider
    } satisfies Finding;
  });
}

function buildPrompt(reportText: string, deterministicSummary: string) {
  return `${schemaInstruction}\n\nDETERMINISTIC CHECK SUMMARY:\n${deterministicSummary}\n\nBRSR REPORT TEXT (page-labelled):\n${reportText.slice(0, 65000)}`;
}

export async function reviewWithGemini(reportText: string, deterministicSummary: string): Promise<ModelReview> {
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  if (!key) return { provider: "Gemini", status: "not_configured", model, findings: [] };
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: buildPrompt(reportText, deterministicSummary) }] }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json" }
      }),
      signal: AbortSignal.timeout(90000)
    });
    if (!response.ok) throw new Error(`Gemini API returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("\n") || "";
    const parsed = safeJson(text);
    return { provider: "Gemini", status: "success", model, summary: String(parsed.summary || ""), findings: normaliseFindings("Gemini", parsed) };
  } catch (error) {
    return { provider: "Gemini", status: "error", model, findings: [], error: error instanceof Error ? error.message : "Unknown Gemini error" };
  }
}

export async function reviewWithGrok(reportText: string, deterministicSummary: string): Promise<ModelReview> {
  const key = process.env.XAI_API_KEY;
  const model = process.env.GROK_MODEL || "grok-4.7";
  if (!key) return { provider: "Grok", status: "not_configured", model, findings: [] };
  try {
    const response = await fetch("https://api.x.ai/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
      body: JSON.stringify({
        model,
        input: [
          { role: "system", content: "You are an independent ESG disclosure reviewer. Be evidence-led, cautious and explicit about uncertainty." },
          { role: "user", content: buildPrompt(reportText, deterministicSummary) }
        ],
        temperature: 0.1,
        max_output_tokens: 5000
      }),
      signal: AbortSignal.timeout(90000)
    });
    if (!response.ok) throw new Error(`Grok API returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const data = await response.json();
    let text = data.output_text || "";
    if (!text && Array.isArray(data.output)) {
      text = data.output.flatMap((item: any) => item.content || []).map((c: any) => c.text || "").join("\n");
    }
    const parsed = safeJson(text);
    return { provider: "Grok", status: "success", model, summary: String(parsed.summary || ""), findings: normaliseFindings("Grok", parsed) };
  } catch (error) {
    return { provider: "Grok", status: "error", model, findings: [], error: error instanceof Error ? error.message : "Unknown Grok error" };
  }
}

export function buildConsensus(reviews: ModelReview[]): Finding[] {
  const successful = reviews.filter(r => r.status === "success");
  if (successful.length < 2) return [];
  const gemini = successful.find(r => r.provider === "Gemini")!;
  const grok = successful.find(r => r.provider === "Grok")!;
  const matches: Finding[] = [];
  for (const a of gemini.findings) {
    const b = grok.findings.find(x =>
      x.pillar === a.pillar &&
      (x.title.toLowerCase().includes(a.title.toLowerCase().slice(0, 16)) ||
       a.title.toLowerCase().includes(x.title.toLowerCase().slice(0, 16)) ||
       jaccard(a.title, x.title) > 0.35)
    );
    if (b) {
      matches.push({
        ...a,
        id: `consensus-${matches.length + 1}`,
        title: `Both models flagged: ${a.title}`,
        description: `Gemini and Grok independently raised a similar issue. Gemini: ${a.description} Grok: ${b.description}`,
        evidence: `Gemini evidence: ${a.evidence} | Grok evidence: ${b.evidence}`,
        recommendation: a.recommendation,
        source: "Model consensus"
      });
    }
  }
  return matches;
}

function jaccard(a: string, b: string) {
  const A = new Set(a.toLowerCase().split(/\W+/).filter(Boolean));
  const B = new Set(b.toLowerCase().split(/\W+/).filter(Boolean));
  const intersection = [...A].filter(x => B.has(x)).length;
  const union = new Set([...A, ...B]).size;
  return union ? intersection / union : 0;
}
