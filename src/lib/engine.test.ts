import { describe, expect, it } from "vitest";
import { ASSUMPTIONS, calculate, calculateLine } from "./engine";
import { MODELS } from "./pricing";
import type { ModelInfo, WorkloadLine } from "./types";

// A fixed catalog so these tests don't change when real prices are updated.
const BIG: ModelInfo = {
  id: "big", label: "Big", provider: "openai", lineup: "flagship", capability: 3,
  price: { input: 10, output: 30, cacheRead: 1, cacheWrite: 12.5, batchDiscount: 0.5, batchStacksWithCache: true },
};
const MID: ModelInfo = {
  id: "mid", label: "Mid", provider: "anthropic", lineup: "mid", capability: 2,
  price: { input: 1, output: 3, cacheRead: 0.1, cacheWrite: 1.25, batchDiscount: 0.5, batchStacksWithCache: true },
};
const SMALL: ModelInfo = {
  id: "small", label: "Small", provider: "google", lineup: "small", capability: 1,
  price: { input: 0.1, output: 0.3, cacheRead: null, cacheWrite: null, batchDiscount: null, batchStacksWithCache: false },
};
const NOSTACK: ModelInfo = {
  id: "nostack", label: "NoStack", provider: "groq", lineup: "mid", capability: 2,
  price: { input: 2, output: 6, cacheRead: 0.2, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: false },
};
const CATALOG = [BIG, MID, SMALL, NOSTACK];

function line(over: Partial<WorkloadLine>): WorkloadLine {
  return {
    id: "l1", modelId: "big", requestsPerMonth: 1000, inputTokens: 1000, outputTokens: 500,
    taskType: "chat", quality: "best", cachedShare: 0, batchableShare: 0, ...over,
  };
}

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 9);

describe("cost engine", () => {
  it("computes base cost as requests × (in × inPrice + out × outPrice) / 1M", () => {
    // chat/best needs tier 3; BIG is the only tier-3 model, so nothing changes but the commitment.
    const r = calculateLine(line({}), CATALOG);
    close(r.currentCost, 1000 * (1000 * 10 + 500 * 30) / 1e6); // = $25
    expect(r.strategy).toBe("keep");
    close(r.savings.model, 0);
  });

  it("does not double count: the lever savings sum exactly to total savings on a model swap", () => {
    const l = line({ taskType: "classification", inputTokens: 4000, cachedShare: 0.5, batchableShare: 0.5 });
    const r = calculateLine(l, CATALOG);
    expect(r.recommendedModelIds).toEqual(["mid"]); // a real swap
    const s = r.savings;
    expect(s.model).toBeGreaterThan(0);
    expect(s.caching).toBeGreaterThan(0);
    expect(s.batch).toBeGreaterThan(0);
    close(s.model + s.caching + s.batch + s.commitment, r.currentCost - r.optimizedCost);

    // Also holds at report level, across several lines.
    const rep = calculate([l, line({ id: "l2", taskType: "chat", quality: "high" }), line({ id: "l3" })], CATALOG);
    const L = rep.savingsByLever;
    close(L.model + L.caching + L.batch + L.commitment, rep.monthlySavings);
    close(rep.currentMonthly - rep.optimizedMonthly, rep.monthlySavings);
  });

  it("prices caching on the NEW model, not the old one", () => {
    const l = line({ taskType: "classification", inputTokens: 4000, cachedShare: 0.5 });
    const r = calculateLine(l, CATALOG);
    expect(r.recommendedModelIds).toEqual(["mid"]);
    const prefix = 2000, rest = 2000, h = ASSUMPTIONS.cacheHitRate;
    const listMid = 1000 * (4000 * 1 + 500 * 3) / 1e6;
    const cachedMid = 1000 * (rest * 1 + prefix * (h * 0.1 + (1 - h) * 1.25) + 500 * 3) / 1e6;
    close(r.afterModel, listMid);
    close(r.savings.caching, listMid - cachedMid);
    // Had caching wrongly used BIG's prices, the saving would be ~10× larger.
    const wrong = 1000 * prefix * (10 - (h * 1 + (1 - h) * 12.5)) / 1e6;
    expect(Math.abs(r.savings.caching - wrong)).toBeGreaterThan(1);
  });

  it("returns near-zero savings when already on the cheapest viable model", () => {
    const r = calculateLine(line({ modelId: "small", taskType: "classification", quality: "good-enough" }), CATALOG);
    expect(r.strategy).toBe("keep");
    close(r.savings.model, 0);
    close(r.savings.caching, 0);
    close(r.savings.batch, 0);
    expect(r.notes.join(" ")).toMatch(/little to save/);
  });

  it("never upgrades to a pricier model, even if the current one is below the quality tier", () => {
    const r = calculateLine(line({ modelId: "small", taskType: "code", quality: "best" }), CATALOG);
    expect(r.strategy).toBe("keep");
    expect(r.recommendedModelIds).toEqual(["small"]);
    expect(r.notes.join(" ")).toMatch(/below the capability tier/);
  });

  it("routes the assumed easy share to a cheaper tier and keeps the rest", () => {
    // chat/high needs tier 2. MID is the cheapest tier-2 model, so downgrade can't help;
    // routing sends 60% to SMALL (tier 1 = one below the requirement).
    const r = calculateLine(line({ modelId: "mid", taskType: "chat", quality: "high" }), CATALOG);
    expect(r.strategy).toBe("route");
    expect(r.recommendedModelIds).toEqual(["small", "mid"]);
    const expected = 600 * (1000 * 0.1 + 500 * 0.3) / 1e6 + 400 * (1000 * 1 + 500 * 3) / 1e6;
    close(r.afterModel, expected);
  });

  it("never routes when the user asked for the best quality", () => {
    const r = calculateLine(line({ modelId: "mid", taskType: "classification", quality: "best" }), CATALOG);
    expect(r.strategy).not.toBe("route");
  });

  it("takes the better of cache vs batch when the provider says they don't stack", () => {
    const l = line({ modelId: "nostack", taskType: "classification", quality: "best", inputTokens: 4000, outputTokens: 100, cachedShare: 0.9, batchableShare: 1 });
    // Force the line to stay on NOSTACK by giving it a catalog with nothing cheaper at tier 2.
    const r = calculateLine(l, [BIG, NOSTACK]);
    const u = (4000 * 2 + 100 * 6) / 1e6;
    const c = (400 * 2 + 3600 * (0.9 * 0.2 + 0.1 * 2) + 100 * 6) / 1e6;
    close(r.afterCaching, 1000 * c);
    close(r.afterBatch, 1000 * Math.min(c, u * 0.5));
  });

  it("skips caching when the repeated prefix is below the provider minimum", () => {
    const r = calculateLine(line({ inputTokens: 1500, cachedShare: 0.5 }), CATALOG); // 750-token prefix
    close(r.savings.caching, 0);
  });

  it("applies the 20% commitment last, on post-batch spend", () => {
    const r = calculateLine(line({ batchableShare: 1 }), CATALOG);
    close(r.savings.commitment, r.afterBatch * 0.2);
    close(r.optimizedCost, r.afterBatch * 0.8);
  });

  it("classifies the verdict by monthly savings thresholds", () => {
    expect(calculate([line({ requestsPerMonth: 10 })], CATALOG).verdict).toBe("small");
    expect(calculate([line({ requestsPerMonth: 1_000_000 })], CATALOG).verdict).toBe("big");
  });

  it("real price catalog is internally consistent", () => {
    const ids = new Set<string>();
    for (const m of MODELS) {
      expect(ids.has(m.id)).toBe(false);
      ids.add(m.id);
      expect(m.price.input).toBeGreaterThan(0);
      expect(m.price.output).toBeGreaterThan(0);
      if (m.price.cacheRead !== null) expect(m.price.cacheRead).toBeLessThan(m.price.input);
    }
    expect(new Set(MODELS.map((m) => m.provider)).size).toBeGreaterThanOrEqual(6);
  });
});
