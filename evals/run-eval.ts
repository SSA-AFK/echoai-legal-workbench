import { writeFile } from "node:fs/promises";
import { engineMode } from "../src/lib/ai/llm";
import { resetDbForTesting } from "../src/lib/db/client";
import { POST as importContract } from "../src/app/api/contracts/route";
import { POST as reviewContract } from "../src/app/api/contracts/[id]/review/route";
import type { ReviewFindingRecord } from "../src/lib/types";
import { goldenDataset } from "./golden-dataset";

const request = (body: object) => new Request("http://localhost/api", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const ratio = (hits: number, total: number) => total ? hits / total : null;
const percent = (result: number | null) => result === null ? "N/A" : `${(result * 100).toFixed(1)}%`;

async function run() {
  process.env.ECHOAI_DB_PATH = ":memory:";
  const cases: CaseResult[] = [];
  for (const sample of goldenDataset) {
    const imported = await importContract(request({
      title: sample.id, category: sample.category, stance: sample.stance, text: sample.text,
    }));
    if (imported.status !== 201) throw new Error(`Fixture ${sample.id} could not be imported: HTTP ${imported.status}`);
    const { contract } = await imported.json();
    const response = await reviewContract(request({}), { params: Promise.resolve({ id: contract.id }) });
    const output = await response.json() as { error?: string; findings?: ReviewFindingRecord[] };
    const findings = output.findings ?? [];
    const valid = response.ok && Array.isArray(output.findings);
    const grounded = findings.filter(finding => finding.excerptGrounded).length;
    const expectedHigh = sample.expected.filter(expectation => expectation.riskLevel === "high");
    const found = (expectation: GoldenCaseExpectation) => findings.some(finding =>
      finding.ruleId === expectation.ruleId && finding.riskLevel === expectation.riskLevel && finding.excerptGrounded);
    const unexpectedHigh = findings.filter(finding => finding.riskLevel === "high" &&
      !expectedHigh.some(expectation => expectation.ruleId === finding.ruleId));
    const matched = valid && sample.expected.every(found) && !unexpectedHigh.length;
    cases.push({
      id: sample.id, stance: sample.stance, category: sample.category, stancePair: sample.stancePair,
      valid, matched, grounded, cited: findings.length, expectedHigh: expectedHigh.length,
      foundHigh: expectedHigh.filter(found).length, negative: sample.negative ?? false,
      falsePositive: !!(sample.negative && findings.some(finding => finding.riskLevel === "high")),
      expected: sample.expected, actual: findings.map(({ ruleId, riskLevel, excerptGrounded }) => ({ ruleId, riskLevel, excerptGrounded })),
      ...(valid ? {} : { error: output.error ?? `HTTP ${response.status}` }),
    });
  }
  const sum = (field: "grounded" | "cited" | "expectedHigh" | "foundHigh") => cases.reduce((total, sample) => total + sample[field], 0);
  const negatives = cases.filter(sample => sample.negative && sample.valid);
  const pairIds = [...new Set(cases.flatMap(sample => sample.stancePair ? [sample.stancePair] : []))];
  const pairs = pairIds.map(pair => cases.filter(sample => sample.stancePair === pair));
  const metrics = {
    jsonValidityRate: ratio(cases.filter(sample => sample.valid).length, cases.length),
    citationGroundingRate: ratio(sum("grounded"), sum("cited")),
    highRiskRecall: ratio(sum("foundHigh"), sum("expectedHigh")),
    negativeFalsePositiveRate: ratio(negatives.filter(sample => sample.falsePositive).length, negatives.length),
    stanceFlipAccuracy: ratio(pairs.filter(pair => pair.length === 2 && pair.every(sample => sample.matched)).length, pairs.length),
  };
  const lines = [
    ["JSON validity", metrics.jsonValidityRate], ["Citation grounding", metrics.citationGroundingRate],
    ["High-risk recall", metrics.highRiskRecall], ["Negative false-positive rate", metrics.negativeFalsePositiveRate],
    ["Stance-flip accuracy", metrics.stanceFlipAccuracy],
  ] as const;
  const mode = engineMode();
  const report = [`# EchoAI review evaluation`, "", `Engine: \`${mode}\` · ${cases.length} cases · ${pairs.length} stance pairs`, "",
    ...lines.map(([label, result]) => `- ${label}: ${percent(result)}`), "",
    "| Case | Category | Stance | Result | Grounded citations |", "| --- | --- | --- | --- | --- |",
    ...cases.map(sample => `| ${sample.id} | ${sample.category} | ${sample.stance} | ${sample.matched ? "Pass" : "Fail"} | ${sample.grounded}/${sample.cited} |`), ""].join("\n");
  await Promise.all([
    writeFile("evals/latest-report.json", JSON.stringify({ engineMode: mode, metrics, cases }, null, 2) + "\n", "utf8"),
    writeFile("evals/latest-report.md", report, "utf8"),
  ]);
  console.log(`EchoAI review evaluation (${mode}, ${cases.length} cases, ${pairs.length} stance pairs)`);
  lines.forEach(([label, result]) => console.log(`${label}: ${percent(result)}`));
  if (cases.some(sample => !sample.matched) || metrics.citationGroundingRate !== 1) process.exitCode = 1;
}

type GoldenCaseExpectation = (typeof goldenDataset)[number]["expected"][number];
interface CaseResult {
  id: string;
  stance: string;
  category: string;
  stancePair?: string;
  valid: boolean;
  matched: boolean;
  grounded: number;
  cited: number;
  expectedHigh: number;
  foundHigh: number;
  negative: boolean;
  falsePositive: boolean;
  expected: GoldenCaseExpectation[];
  actual: Array<{ ruleId: string | null; riskLevel: string; excerptGrounded: boolean }>;
  error?: string;
}

run().catch(error => { console.error(error); process.exitCode = 1; }).finally(resetDbForTesting);
