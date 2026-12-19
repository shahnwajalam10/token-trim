import type { Capability, Quality, TaskType } from "./types";

/**
 * Minimum capability tier a model needs for a given task at a given quality bar.
 * 3 = frontier, 2 = strong, 1 = basic. Rationale and sources: MODEL_TIERS.md.
 *
 * This table is a judgment call informed by benchmarks, not a measurement:
 * - Classification / extraction are narrow tasks where small models score close
 *   to frontier models on public evals, so even "best" only needs tier 2.
 * - Code and multi-step reasoning show the widest gap between tiers on
 *   coding/reasoning leaderboards, so "best" needs tier 3 and nothing goes below 2.
 */
export const REQUIRED_CAPABILITY: Record<TaskType, Record<Quality, Capability>> = {
  classification: { best: 2, high: 1, "good-enough": 1 },
  extraction: { best: 2, high: 1, "good-enough": 1 },
  summarization: { best: 2, high: 2, "good-enough": 1 },
  rag: { best: 3, high: 2, "good-enough": 1 },
  chat: { best: 3, high: 2, "good-enough": 1 },
  code: { best: 3, high: 2, "good-enough": 2 },
  reasoning: { best: 3, high: 3, "good-enough": 2 },
};

export function requiredCapability(task: TaskType, quality: Quality): Capability {
  return REQUIRED_CAPABILITY[task][quality];
}

export const CAPABILITY_LABEL: Record<Capability, string> = {
  3: "Frontier",
  2: "Strong",
  1: "Basic",
};
