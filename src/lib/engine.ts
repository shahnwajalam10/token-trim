/**
 * TokenTrim cost engine. Deterministic, pure, no network, no AI.
 *
 * Lever order (documented in ARCHITECTURE.md):
 *   1. Model choice: keep, downgrade (cheapest model meeting the quality tier) or
 *      route (easy share → cheaper tier). Alternatives, never stacked; best one wins.
 *   2. Prompt caching, priced on the model(s) chosen in step 1.
 *   3. Batch on the batchable share, applied to the post-caching cost.
 *      If the provider doesn't stack batch with caching, batched requests take
 *      the cheaper of (cached, uncached-with-batch-discount).
 *   4. Meterline committed discount (flat 20%) on what remains.
 *
 * Each lever's saving is (cost before step) − (cost after step), so the savings
 * telescope: model + caching + batch + commitment === current − optimized, exactly.
 */
import { MODELS } from "./pricing";
import { requiredCapability } from "./tiers";
import type {
  LeverSavings,
  LineResult,
  ModelInfo,
  ModelOption,
  ReportResult,
  WorkloadLine,
} from "./types";

export const ASSUMPTIONS = {
  /** Share of repeated-prefix reads that hit a warm cache; the rest pay the write price. */
  cacheHitRate: 0.9,
  /** Providers won't cache prefixes shorter than ~1,024 tokens. */
  minCacheablePrefix: 1024,
  /** Routing assumption: 60% of requests are "easy" and can go to a cheaper tier, 40% stay put. */
  routingEasyShare: 0.6,
  /** Meterline committed-use discount. */
  commitmentDiscount: 0.2,
  bigSavingsMonthly: 1000,
  smallSavingsMonthly: 50,
} as const;

interface Segment {
  model: ModelInfo;
  requests: number;
}

interface SegmentCosts {
  list: number;
  cached: number;
  batched: number;
  cacheUsed: boolean;
}

const PER_M = 1_000_000;

/** Per-request cost with no caching. */
export function uncachedRequestCost(m: ModelInfo, inTok: number, outTok: number): number {
  return (inTok * m.price.input + outTok * m.price.output) / PER_M;
}

/** Per-request cost if the repeated prefix is cached (hit rate applied). Null if not cacheable. */
export function cachedRequestCost(
  m: ModelInfo,
  inTok: number,
  outTok: number,
  cachedShare: number,
): number | null {
  const p = m.price;
  if (p.cacheRead === null) return null;
  const prefix = inTok * cachedShare;
  if (prefix < ASSUMPTIONS.minCacheablePrefix) return null;
  const rest = inTok - prefix;
  const write = p.cacheWrite ?? p.input;
  const h = ASSUMPTIONS.cacheHitRate;
  const prefixCost = prefix * (h * p.cacheRead + (1 - h) * write);
  return (rest * p.input + prefixCost + outTok * p.output) / PER_M;
}

function segmentCosts(seg: Segment, line: WorkloadLine): SegmentCosts {
  const { model: m, requests } = seg;
  const u = uncachedRequestCost(m, line.inputTokens, line.outputTokens);
  const cRaw = cachedRequestCost(m, line.inputTokens, line.outputTokens, line.cachedShare);
  // Only use caching when it actually lowers cost (write premiums can make it worse).
  const cacheUsed = cRaw !== null && cRaw < u;
  const c = cacheUsed ? (cRaw as number) : u;

  const d = m.price.batchDiscount;
  let perReq = c;
  if (d !== null && line.batchableShare > 0) {
    const batchedReq = m.price.batchStacksWithCache ? c * (1 - d) : Math.min(c, u * (1 - d));
    perReq = (1 - line.batchableShare) * c + line.batchableShare * batchedReq;
  }
  return { list: requests * u, cached: requests * c, batched: requests * perReq, cacheUsed };
}

interface Plan {
  strategy: LineResult["strategy"];
  segments: Segment[];
  list: number;
  cached: number;
  batched: number;
  cacheUsed: boolean;
}

function evaluate(strategy: Plan["strategy"], segments: Segment[], line: WorkloadLine): Plan {
  let list = 0, cached = 0, batched = 0, cacheUsed = false;
  for (const s of segments) {
    const c = segmentCosts(s, line);
    list += c.list;
    cached += c.cached;
    batched += c.batched;
    cacheUsed ||= c.cacheUsed;
  }
  return { strategy, segments, list, cached, batched, cacheUsed };
}

function cheapestByList(models: ModelInfo[], line: WorkloadLine): ModelInfo | undefined {
  let best: ModelInfo | undefined;
  let bestCost = Infinity;
  for (const m of models) {
    const c = uncachedRequestCost(m, line.inputTokens, line.outputTokens);
    if (c < bestCost) {
      best = m;
      bestCost = c;
    }
  }
  return best;
}

export function calculateLine(line: WorkloadLine, catalog: ModelInfo[] = MODELS): LineResult {
  const current = catalog.find((m) => m.id === line.modelId);
  if (!current) throw new Error(`Unknown model: ${line.modelId}`);

  const required = requiredCapability(line.taskType, line.quality);
  const viable = catalog.filter((m) => m.capability >= required);
  const R = line.requestsPerMonth;
  const notes: string[] = [];

  const keep = evaluate("keep", [{ model: current, requests: R }], line);
  const plans: Plan[] = [keep];

  // Downgrade: every viable model is a candidate; it must not cost more at list price.
  for (const m of viable) {
    if (m.id === current.id) continue;
    const p = evaluate("downgrade", [{ model: m, requests: R }], line);
    if (p.list <= keep.list) plans.push(p);
  }

  // Routing: easy share → cheapest model one tier below the requirement; the rest stays.
  if (line.quality !== "best") {
    const easyTier = Math.max(1, required - 1);
    const easy = cheapestByList(
      catalog.filter((m) => m.capability >= easyTier && m.id !== current.id),
      line,
    );
    if (easy) {
      const easyReq = R * ASSUMPTIONS.routingEasyShare;
      const p = evaluate(
        "route",
        [
          { model: easy, requests: easyReq },
          { model: current, requests: R - easyReq },
        ],
        line,
      );
      if (p.list < keep.list) plans.push(p);
    }
  }

  // Pick the plan with the lowest cost after caching + batch. Ties keep the current model.
  let chosen = keep;
  for (const p of plans) if (p.batched < chosen.batched - 1e-9) chosen = p;

  const currentCost = keep.list;
  const afterModel = chosen.list;
  const afterCaching = chosen.cached;
  const afterBatch = chosen.batched;
  const optimizedCost = afterBatch * (1 - ASSUMPTIONS.commitmentDiscount);

  const savings: LeverSavings = {
    model: currentCost - afterModel,
    caching: afterModel - afterCaching,
    batch: afterCaching - afterBatch,
    commitment: afterBatch - optimizedCost,
  };

  // Top 3 single-model options that meet the quality bar (current model always considered).
  const optionModels = viable.some((m) => m.id === current.id) ? viable : [...viable, current];
  const topOptions: ModelOption[] = optionModels
    .map((m) => {
      const p = evaluate("downgrade", [{ model: m, requests: R }], line);
      return { modelId: m.id, monthlyCost: p.batched, savingsVsCurrent: currentCost - p.batched };
    })
    .sort((a, b) => a.monthlyCost - b.monthlyCost)
    .slice(0, 3);

  if (current.capability < required) {
    notes.push(
      "Your current model is below the capability tier we'd normally suggest for this task and quality bar. We won't recommend an upgrade, but check quality.",
    );
  }
  if (chosen.strategy === "keep" && savings.caching < 0.005 && savings.batch < 0.005) {
    notes.push(
      "You're already on the cheapest model that meets this quality bar, and caching/batch don't help here. Honest answer: little to save on this line.",
    );
  }
  if (chosen.strategy === "route") {
    notes.push(
      `Routing assumes ${Math.round(ASSUMPTIONS.routingEasyShare * 100)}% of requests are easy enough for a cheaper tier. This is an assumption: measure your own split before relying on it.`,
    );
  }
  if (line.cachedShare > 0 && !chosen.cacheUsed) {
    notes.push(
      "Caching doesn't apply: the repeated prefix is under ~1,024 tokens, the provider has no prompt caching for this model, or the write premium outweighs the saving.",
    );
  }
  if (current.provider === "anthropic" && current.id === "claude-haiku-5-5" && line.inputTokens > 100_000) {
    notes.push("Haiku 5.5 prompts over 100K tokens are billed at a higher rate that this estimate doesn't model.");
  }

  return {
    lineId: line.id,
    currentModelId: current.id,
    strategy: chosen.strategy,
    recommendedModelIds: chosen.segments.map((s) => s.model.id),
    currentCost,
    afterModel,
    afterCaching,
    afterBatch,
    optimizedCost,
    savings,
    topOptions,
    notes,
  };
}

export function calculate(
  lines: WorkloadLine[],
  catalog: ModelInfo[] = MODELS,
  pricingVersion = "custom",
): ReportResult {
  const results = lines.map((l) => calculateLine(l, catalog));
  const sum = (f: (r: LineResult) => number) => results.reduce((a, r) => a + f(r), 0);
  const currentMonthly = sum((r) => r.currentCost);
  const optimizedMonthly = sum((r) => r.optimizedCost);
  const monthlySavings = currentMonthly - optimizedMonthly;
  const verdict =
    monthlySavings > ASSUMPTIONS.bigSavingsMonthly
      ? "big"
      : monthlySavings < ASSUMPTIONS.smallSavingsMonthly
        ? "small"
        : "moderate";
  return {
    pricingVersion,
    currentMonthly,
    optimizedMonthly,
    monthlySavings,
    annualSavings: monthlySavings * 12,
    savingsByLever: {
      model: sum((r) => r.savings.model),
      caching: sum((r) => r.savings.caching),
      batch: sum((r) => r.savings.batch),
      commitment: sum((r) => r.savings.commitment),
    },
    lines: results,
    verdict,
  };
}
