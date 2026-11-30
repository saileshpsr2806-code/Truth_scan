export type Pillar = "Environmental" | "Social" | "Governance" | "Unclassified";
export type Severity = "High" | "Medium" | "Low" | "Info";

export interface ExtractedMetric {
  name: string;
  pillar: Pillar;
  value: number | null;
  unit: string;
  evidence: string;
  page: number;
  confidence: "High" | "Medium" | "Low";
}

export interface Finding {
  id: string;
  title: string;
  pillar: Pillar;
  severity: Severity;
  description: string;
  evidence: string;
  recommendation: string;
  sourcePage?: number;
  source: "Deterministic rule" | "Gemini" | "Grok" | "Model consensus";
}

export interface ModelReview {
  provider: "Gemini" | "Grok";
  status: "success" | "not_configured" | "error";
  model: string;
  summary?: string;
  findings: Finding[];
  error?: string;
}

export interface AnalysisResult {
  fileName: string;
  pages: number;
  characters: number;
  metrics: ExtractedMetric[];
  deterministicFindings: Finding[];
  modelReviews: ModelReview[];
  consensusFindings: Finding[];
  limitations: string[];
  analysedAt: string;
}
