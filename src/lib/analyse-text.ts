import type { ExtractedMetric, Finding, Pillar } from "./types";

type PageText = { page: number; text: string };

const RULES: Array<{
  name: string; pillar: Pillar; patterns: RegExp[]; unit: string;
}> = [
  { name: "Scope 1 emissions", pillar: "Environmental", patterns: [/scope\s*1[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(tco2e|tonnes?\s*co2e|mtco2e)/i, /direct\s+ghg\s+emissions[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(tco2e|tonnes?\s*co2e)/i], unit: "tCO2e" },
  { name: "Scope 2 emissions", pillar: "Environmental", patterns: [/scope\s*2[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(tco2e|tonnes?\s*co2e|mtco2e)/i], unit: "tCO2e" },
  { name: "Scope 3 emissions", pillar: "Environmental", patterns: [/scope\s*3[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(tco2e|tonnes?\s*co2e|mtco2e)/i], unit: "tCO2e" },
  { name: "Energy consumption", pillar: "Environmental", patterns: [/(?:total\s+)?energy\s+consumption[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(gj|gwh|mwh|kwh)/i], unit: "as reported" },
  { name: "Water consumption", pillar: "Environmental", patterns: [/(?:total\s+)?water\s+consumption[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(kl|kilolitres?|m3|cubic\s*met(?:er|re)s?)/i], unit: "as reported" },
  { name: "Waste generated", pillar: "Environmental", patterns: [/(?:total\s+)?waste\s+generated[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(tonnes?|mt|kg)/i], unit: "as reported" },
  { name: "Female workforce", pillar: "Social", patterns: [/(?:women|female)\s+(?:employees|workforce|workers)[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(%|percent|employees|persons)?/i], unit: "as reported" },
  { name: "Work-related injuries", pillar: "Social", patterns: [/(?:recordable\s+)?work[- ]related\s+injuries[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(cases|incidents)?/i], unit: "cases" },
  { name: "Board independence", pillar: "Governance", patterns: [/(?:independent\s+directors|board\s+independence)[^.\n]{0,100}?(\d[\d,]*(?:\.\d+)?)\s*(%|percent)?/i], unit: "%" }
];

function numeric(raw: string): number | null {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function extractMetrics(pages: PageText[]): ExtractedMetric[] {
  const output: ExtractedMetric[] = [];
  for (const page of pages) {
    for (const rule of RULES) {
      for (const pattern of rule.patterns) {
        const match = pattern.exec(page.text);
        if (match) {
          const value = numeric(match[1]);
          const evidence = page.text.slice(Math.max(0, match.index - 90), Math.min(page.text.length, match.index + match[0].length + 90)).replace(/\s+/g, " ").trim();
          output.push({
            name: rule.name,
            pillar: rule.pillar,
            value,
            unit: match[2] || rule.unit,
            evidence,
            page: page.page,
            confidence: value === null ? "Low" : "Medium"
          });
          break;
        }
      }
    }
  }
  const seen = new Set<string>();
  return output.filter(m => {
    const key = `${m.name}|${m.page}|${m.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 100);
}

const TOPICS: Array<{ pillar: Pillar; label: string; words: string[] }> = [
  { pillar: "Environmental", label: "Climate and emissions", words: ["greenhouse gas", "ghg", "scope 1", "scope 2", "scope 3", "carbon", "emission", "climate"] },
  { pillar: "Environmental", label: "Energy and renewables", words: ["energy consumption", "renewable energy", "solar", "wind energy", "fuel consumption"] },
  { pillar: "Environmental", label: "Water stewardship", words: ["water withdrawal", "water consumption", "water recycled", "water discharge"] },
  { pillar: "Environmental", label: "Waste and circularity", words: ["waste generated", "recycled", "recycling", "hazardous waste", "circular economy"] },
  { pillar: "Social", label: "Workforce and diversity", words: ["employees", "workforce", "female", "women employees", "gender diversity"] },
  { pillar: "Social", label: "Health and safety", words: ["injury", "fatality", "health and safety", "lost time injury", "ltifr"] },
  { pillar: "Social", label: "Human rights", words: ["human rights", "child labour", "forced labour", "grievance", "working conditions"] },
  { pillar: "Social", label: "Training and development", words: ["training hours", "skill development", "employee training"] },
  { pillar: "Governance", label: "Board oversight", words: ["board of directors", "independent director", "board diversity", "audit committee"] },
  { pillar: "Governance", label: "Ethics and compliance", words: ["anti-corruption", "anti bribery", "whistleblower", "ethics", "code of conduct"] },
  { pillar: "Governance", label: "Risk and accountability", words: ["risk management", "business responsibility", "data privacy", "cyber security"] }
];

export function buildDeterministicFindings(pages: PageText[], metrics: ExtractedMetric[]): Finding[] {
  const allText = pages.map(p => p.text).join("\n").toLowerCase();
  const findings: Finding[] = [];
  const expected = [
    { label: "Climate and emissions", pillar: "Environmental" as Pillar, words: ["scope 1", "scope 2", "greenhouse gas", "emission"] },
    { label: "Energy and renewables", pillar: "Environmental" as Pillar, words: ["energy consumption", "renewable energy", "energy"] },
    { label: "Water stewardship", pillar: "Environmental" as Pillar, words: ["water withdrawal", "water consumption", "water"] },
    { label: "Waste management", pillar: "Environmental" as Pillar, words: ["waste generated", "waste management", "waste"] },
    { label: "Workforce and diversity", pillar: "Social" as Pillar, words: ["employees", "workforce", "gender diversity"] },
    { label: "Health and safety", pillar: "Social" as Pillar, words: ["work-related injury", "health and safety", "fatality"] },
    { label: "Human rights", pillar: "Social" as Pillar, words: ["human rights", "child labour", "forced labour"] },
    { label: "Board oversight", pillar: "Governance" as Pillar, words: ["board of directors", "independent director", "board composition"] },
    { label: "Ethics and compliance", pillar: "Governance" as Pillar, words: ["anti-corruption", "whistleblower", "code of conduct"] }
  ];

  for (const item of expected) {
    const present = item.words.some(w => allText.includes(w));
    if (!present) {
      findings.push({
        id: `gap-${findings.length + 1}`,
        title: `Potential disclosure gap: ${item.label}`,
        pillar: item.pillar,
        severity: "Medium",
        description: `The text extraction did not identify a clear reference to ${item.label.toLowerCase()}. This may indicate a disclosure gap, a different term, or an extraction limitation.`,
        evidence: "No matching phrase found in extracted PDF text.",
        recommendation: `Review the original BRSR report and confirm whether ${item.label.toLowerCase()} is disclosed under another heading or terminology.`,
        source: "Deterministic rule"
      });
    }
  }

  const byName = new Map<string, ExtractedMetric[]>();
  for (const m of metrics) {
    const list = byName.get(m.name) || [];
    list.push(m);
    byName.set(m.name, list);
  }
  for (const [name, list] of byName) {
    const values = list.map(m => m.value).filter((v): v is number => v !== null && v >= 0);
    if (values.length >= 2) {
      const min = Math.min(...values), max = Math.max(...values);
      if (min > 0 && max / min >= 5) {
        const item = list.find(m => m.value === max)!;
        findings.push({
          id: `variation-${findings.length + 1}`,
          title: `Large variation detected: ${name}`,
          pillar: item.pillar,
          severity: "Medium",
          description: `Extracted values for ${name} differ by at least 5x within this report. This may reflect different boundaries, units, locations or reporting periods.`,
          evidence: list.map(m => `Page ${m.page}: ${m.value} ${m.unit}`).join(" | "),
          recommendation: "Check whether the observations refer to the same reporting boundary, unit and time period before interpreting the variation.",
          sourcePage: item.page,
          source: "Deterministic rule"
        });
      }
    }
  }

  const topicCount = TOPICS.filter(t => t.words.some(w => allText.includes(w))).length;
  if (topicCount === 0) {
    findings.push({
      id: "extraction-warning",
      title: "Limited ESG text detected",
      pillar: "Unclassified",
      severity: "High",
      description: "The PDF text layer produced little or no recognisable ESG terminology. It may be scanned, image-based, password-protected or in an unsupported layout.",
      evidence: "Automated text extraction did not identify the expected ESG terms.",
      recommendation: "Use a text-based PDF or run OCR on the scanned report before repeating the analysis.",
      source: "Deterministic rule"
    });
  }
  return findings.slice(0, 40);
}

export function countCoverage(pages: PageText[]) {
  const text = pages.map(p => p.text).join(" ").toLowerCase();
  return TOPICS.map(topic => ({
    pillar: topic.pillar,
    topic: topic.label,
    found: topic.words.some(w => text.includes(w))
  }));
}
