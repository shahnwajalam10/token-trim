import { describe, expect, it } from "vitest";
import { parseIntakeOutput } from "./schema";

const flags = {
  modelId: false, requestsPerMonth: false, inputTokens: true, outputTokens: true,
  taskType: false, quality: true, cachedShare: true, batchableShare: true,
};
const goodLine = {
  modelId: "gpt-6.3-astra", requestsPerMonth: 40000, inputTokens: 2000, outputTokens: 400,
  taskType: "chat", quality: "high", cachedShare: 0.6, batchableShare: 0,
  inferred: flags, sourcePhrase: "40k chats on a GPT-4-class model",
};

describe("LLM intake output validation", () => {
  it("accepts valid JSON that matches the schema", () => {
    const r = parseIntakeOutput(JSON.stringify({ lines: [goodLine] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.lines[0].inferred.inputTokens).toBe(true);
  });

  it("tolerates a markdown code fence around the JSON", () => {
    const r = parseIntakeOutput("```json\n" + JSON.stringify({ lines: [goodLine] }) + "\n```");
    expect(r.ok).toBe(true);
  });

  it("rejects non-JSON output", () => {
    const r = parseIntakeOutput("Sure! Here is your workload: 40k chats");
    expect(r.ok).toBe(false);
  });

  it("rejects a model id that is not in the price catalog", () => {
    const r = parseIntakeOutput({ lines: [{ ...goodLine, modelId: "gpt-4" }] });
    expect(r.ok).toBe(false);
  });

  it("rejects missing inferred flags", () => {
    const { inferred: _omit, ...noFlags } = goodLine;
    void _omit;
    expect(parseIntakeOutput({ lines: [noFlags] }).ok).toBe(false);
  });

  it("rejects out-of-range shares and negative volumes", () => {
    expect(parseIntakeOutput({ lines: [{ ...goodLine, cachedShare: 60 }] }).ok).toBe(false);
    expect(parseIntakeOutput({ lines: [{ ...goodLine, requestsPerMonth: -5 }] }).ok).toBe(false);
  });

  it("rejects an empty line list", () => {
    expect(parseIntakeOutput({ lines: [] }).ok).toBe(false);
  });
});
