import type { ModelInfo, ProviderId } from "./types";

/**
 * Price catalog. USD per 1M tokens, standard (non-priority) tier.
 * Every number is sourced in PRICING_SOURCES.md; capability tiers in MODEL_TIERS.md.
 * Bump PRICING_VERSION whenever any number changes: stored reports record it.
 */
export const PRICING_VERSION = "2026-12-18";

export const PROVIDER_LABEL: Record<ProviderId, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  mistral: "Mistral",
  deepseek: "DeepSeek",
  groq: "Groq (open-weight)",
};

export const MODELS: ModelInfo[] = [
  // ── OpenAI ── cache write 1.25x input (30-min cache); batch -50%, batch table prices cached input too.
  {
    id: "gpt-6.3-astra", label: "GPT-6.3 Astra", provider: "openai", lineup: "flagship", capability: 3,
    price: { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10, batchDiscount: 0.5, batchStacksWithCache: true },
  },
  {
    id: "gpt-6.2-sol", label: "GPT-6.2 Sol", provider: "openai", lineup: "mid", capability: 3,
    price: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, batchDiscount: 0.5, batchStacksWithCache: true },
  },
  {
    id: "gpt-6.1-terra", label: "GPT-6.1 Terra", provider: "openai", lineup: "mid", capability: 2,
    price: { input: 1, output: 5, cacheRead: 0.05, cacheWrite: 1.25, batchDiscount: 0.5, batchStacksWithCache: true },
  },
  {
    id: "gpt-6-luna", label: "GPT-6 Luna", provider: "openai", lineup: "small", capability: 1,
    price: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, batchDiscount: 0.5, batchStacksWithCache: true },
  },

  // ── Anthropic ── 5-min cache write 1.25x input; batch -50%; docs: "Batch API and prompt caching discounts can be combined."
  {
    id: "claude-fable-5-2", label: "Claude Fable 5.2", provider: "anthropic", lineup: "flagship", capability: 3,
    price: { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10, batchDiscount: 0.5, batchStacksWithCache: true },
  },
  {
    id: "claude-opus-5-5", label: "Claude Opus 5.5", provider: "anthropic", lineup: "flagship", capability: 3,
    price: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, batchDiscount: 0.5, batchStacksWithCache: true },
  },
  {
    id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", provider: "anthropic", lineup: "mid", capability: 3,
    price: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, batchDiscount: 0.5, batchStacksWithCache: true },
  },
  {
    id: "claude-haiku-5-5", label: "Claude Haiku 5.5", provider: "anthropic", lineup: "small", capability: 2,
    // ≤100K-token prompt rate. Above 100K Haiku 5.5 costs 0.50 / 2.50 (see PRICING_SOURCES.md).
    price: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, batchDiscount: 0.5, batchStacksWithCache: true },
  },

  // ── Google ── implicit caching, no write premium until 2027-01-12; batch -50% with its own cached-input price.
  {
    id: "gemini-4-carbon", label: "Gemini 4 Carbon", provider: "google", lineup: "flagship", capability: 3,
    price: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: true },
  },
  {
    id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", provider: "google", lineup: "mid", capability: 2,
    price: { input: 1.5, output: 7.5, cacheRead: 0.075, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: true },
  },
  {
    id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", provider: "google", lineup: "small", capability: 1,
    price: { input: 0.3, output: 2.5, cacheRead: 0.03, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: true },
  },

  // ── Mistral ── cached tokens at 10% of input; batch -50%; no statement on stacking → assume they don't.
  {
    id: "mistral-large-4-0", label: "Mistral Large 4", provider: "mistral", lineup: "flagship", capability: 1,
    price: { input: 0.7, output: 2.1, cacheRead: 0.07, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: false },
  },
  {
    id: "mistral-small-2603", label: "Mistral Small 4", provider: "mistral", lineup: "mid", capability: 1,
    price: { input: 0.15, output: 0.6, cacheRead: 0.015, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: false },
  },
  {
    id: "ministral-8b-2512", label: "Ministral 8B", provider: "mistral", lineup: "small", capability: 1,
    price: { input: 0.15, output: 0.15, cacheRead: 0.015, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: false },
  },

  // ── DeepSeek ── peak-hour prices (conservative; off-peak is 50% lower). Automatic caching, no batch API.
  // DeepSeek currently sells only two models, so there is no separate "small" tier.
  {
    id: "deepseek-v4-pro", label: "DeepSeek V4 Pro", provider: "deepseek", lineup: "flagship", capability: 1,
    price: { input: 1.32, output: 3.96, cacheRead: 0.044, cacheWrite: null, batchDiscount: null, batchStacksWithCache: false },
  },
  {
    id: "deepseek-flash", label: "DeepSeek V4.1 Flash", provider: "deepseek", lineup: "small", capability: 2,
    price: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: null, batchDiscount: null, batchStacksWithCache: false },
  },

  // ── Groq (hosted open-weight) ── cached input -50% (gpt-oss only); batch -50%; docs: they do NOT stack.
  {
    id: "openai/gpt-oss-120b", label: "gpt-oss-120b on Groq", provider: "groq", lineup: "flagship", capability: 1,
    price: { input: 0.33, output: 0.71, cacheRead: 0.17, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: false },
  },
  {
    id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B on Groq (preview)", provider: "groq", lineup: "mid", capability: 1,
    price: { input: 0.8, output: 4, cacheRead: null, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: false },
  },
  {
    id: "openai/gpt-oss-20b", label: "gpt-oss-20b on Groq", provider: "groq", lineup: "small", capability: 1,
    price: { input: 0.17, output: 0.36, cacheRead: 0.09, cacheWrite: null, batchDiscount: 0.5, batchStacksWithCache: false },
  },
];

const BY_ID = new Map(MODELS.map((m) => [m.id, m]));

export function getModel(id: string): ModelInfo | undefined {
  return BY_ID.get(id);
}

export const MODEL_IDS = MODELS.map((m) => m.id) as [string, ...string[]];
