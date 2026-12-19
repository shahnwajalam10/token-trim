// Shared domain types. No runtime code lives here.

export type ProviderId =
  | "openai"
  | "anthropic"
  | "google"
  | "mistral"
  | "deepseek"
  | "groq";

/** Position inside the provider's own lineup. */
export type LineupTier = "flagship" | "mid" | "small";

/**
 * Capability tier used for substitution decisions (see MODEL_TIERS.md).
 * 3 = frontier, 2 = strong, 1 = basic.
 */
export type Capability = 1 | 2 | 3;

export const TASK_TYPES = [
  "chat",
  "classification",
  "extraction",
  "summarization",
  "rag",
  "code",
  "reasoning",
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const QUALITY_LEVELS = ["best", "high", "good-enough"] as const;
export type Quality = (typeof QUALITY_LEVELS)[number];

/** USD per 1M tokens. */
export interface Price {
  input: number;
  output: number;
  /** Price of a cached-prefix read, or null if the provider has no prompt caching for this model. */
  cacheRead: number | null;
  /** Price of writing the prefix to cache (null = same as input, no premium). */
  cacheWrite: number | null;
  /** Fractional discount for the batch API, e.g. 0.5. null = no batch API. */
  batchDiscount: number | null;
  /** Whether the provider documents/prices batch + cache together. */
  batchStacksWithCache: boolean;
}

export interface ModelInfo {
  id: string;
  label: string;
  provider: ProviderId;
  lineup: LineupTier;
  capability: Capability;
  price: Price;
}

/** One row of the user's workload. */
export interface WorkloadLine {
  id: string;
  modelId: string;
  requestsPerMonth: number;
  inputTokens: number; // per request
  outputTokens: number; // per request
  taskType: TaskType;
  quality: Quality;
  /** Share (0..1) of input tokens that are a repeated prefix (system prompt, few-shot, docs). */
  cachedShare: number;
  /** Share (0..1) of requests that can tolerate async (≤24h) processing. */
  batchableShare: number;
}

export type Lever = "model" | "caching" | "batch" | "commitment";

export interface LeverSavings {
  model: number;
  caching: number;
  batch: number;
  commitment: number;
}

export interface ModelOption {
  modelId: string;
  /** Monthly cost on this model after caching + batch, before commitment. */
  monthlyCost: number;
  savingsVsCurrent: number;
}

export interface LineResult {
  lineId: string;
  currentModelId: string;
  strategy: "keep" | "downgrade" | "route";
  /** Model(s) the line ends up on. For "route" there are two. */
  recommendedModelIds: string[];
  currentCost: number;
  afterModel: number;
  afterCaching: number;
  afterBatch: number;
  optimizedCost: number; // after commitment
  savings: LeverSavings;
  topOptions: ModelOption[];
  notes: string[];
}

export interface ReportResult {
  pricingVersion: string;
  currentMonthly: number;
  optimizedMonthly: number;
  monthlySavings: number;
  annualSavings: number;
  savingsByLever: LeverSavings;
  lines: LineResult[];
  verdict: "big" | "moderate" | "small";
}
